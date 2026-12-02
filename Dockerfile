# No `# syntax=` directive and no `RUN --mount`: both hard-require BuildKit, and the only
# builder on this host is the legacy one (`docker buildx version` -> "unknown command";
# `docker build` prints the legacy-builder deprecation notice). The legacy builder does
# not degrade gracefully on `RUN --mount` -- it aborts with "dockerfile parse error:
# unknown flag: mount". A cache mount would buy little here anyway: it is local to the
# builder, and the COPY-lockfile-then-npm-ci split already provides the real caching win.

# One ARG keeps all three FROM lines from drifting. Pre-FROM ARG works on both builders.
ARG NODE_IMAGE=node:22.23.4-alpine

# --------------------------------------------------------------------------- compile
FROM ${NODE_IMAGE} AS builder

WORKDIR /app

# Explicit filenames, not `package*.json`: a glob succeeds if it matches even one file,
# so a missing or ignored package-lock.json would slip through to a confusing `npm ci`
# error. This fails at COPY, naming the file.
COPY package.json package-lock.json ./

# NODE_ENV is deliberately NOT set in this stage. Verified with npm 11:
#   NODE_ENV=production npm config get omit  ->  dev
# Setting it here would skip typescript and `npm run build` (tsc) would not exist.
#
# `npm ci`, never `npm install`, and that is load-bearing rather than stylistic:
# package.json declares discord.js ^14.16.3 but the lockfile pins 14.25.1, and
# src/index.ts listens on `clientReady`, an event that only exists in recent 14.x. A
# floating resolve down to 14.16 would leave that handler silent -- no channel
# validation, no Sheets init, a bot that appears online and never answers.
#
# --ignore-scripts costs nothing: across all 90 installed packages there is no
# preinstall/install/postinstall script at all. The only lifecycle entries are `prepare`
# scripts, which npm never runs for dependencies installed from registry tarballs. There
# are also zero native modules (no *.node, no binding.gyp), so nothing needs node-gyp.
RUN npm ci --ignore-scripts

# Only the compile inputs, deliberately narrower than `COPY . .`: .env and
# credentials.json then cannot reach a build layer even if .dockerignore is deleted.
# (.dockerignore is still required -- it is what keeps them out of the context tar sent
# to the daemon in the first place.)
COPY tsconfig.json ./
COPY src ./src

# tsc emits a FLAT dist/ (rootDir=./src, outDir=./dist): dist/index.js, dist/config.js,
# dist/healthcheck.js, ... There is no dist/src/. This guard turns a silent entry-point
# relocation into a loud build failure, so neither CMD nor HEALTHCHECK can ever point at
# a file the build did not produce.
RUN npm run build \
 && for required in dist/index.js dist/healthcheck.js; do \
      if [ ! -f "$required" ]; then \
        echo "FATAL: $required is missing after 'npm run build'."; \
        echo "tsc rootDir/outDir changed -- update CMD and HEALTHCHECK to match."; \
        find dist -name '*.js' -print; \
        exit 1; \
      fi; \
    done

# ------------------------------------------------------- production dependency closure
# A separate stage rather than `npm prune --omit=dev` in the builder, so this layer's
# cache key is package.json + package-lock.json alone. A src/-only change then rebuilds
# just the compile step and reuses this ~146 MB layer (116 MB of it googleapis).
#
# The honest cost: under the legacy builder the stages run sequentially and there is no
# shared npm cache, so a *cold* build installs the production closure twice. If cold
# build time ever becomes the constraint, drop this stage, append
# `&& npm prune --omit=dev` to the build RUN above, and copy node_modules from `builder`.
FROM ${NODE_IMAGE} AS prod-deps

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

# --------------------------------------------------------------------------- runtime
FROM ${NODE_IMAGE} AS runner

# First instruction after FROM so this ~72 KB layer caches independently of the app.
# dumb-init is in the alpine community repo, already enabled in this image. It reaps
# zombies and forwards signals, neither of which `node` does as PID 1.
RUN apk add --no-cache dumb-init

# HEALTH_FILE is baked in so the bot and the probe cannot disagree about the path, and so
# the image documents where it writes. It must stay outside /app -- see the COPY note.
ENV NODE_ENV=production \
    HEALTH_FILE=/tmp/discord-role-manager-health.json

WORKDIR /app

# Ordered least- to most-frequently-changed for cache efficiency.
#
# Deliberately NOT --chown=node:node. The only path the app writes is $HEALTH_FILE under
# /tmp (mode 1777); nothing is written inside /app. Leaving these root-owned while running
# as `node` means an RCE cannot overwrite the app's own code or its dependencies to
# persist. The "COPY leaves root ownership, so use --chown" rule exists for apps that must
# write into their own tree; this one must not.
#
# Consequence to remember: running this with --read-only also needs --tmpfs /tmp.
COPY --from=prod-deps /app/node_modules ./node_modules
COPY package.json ./
COPY --from=builder /app/dist ./dist

USER node

# No EXPOSE: this is a Discord gateway client. It opens an outbound WebSocket and serves
# no HTTP, so there is no port to publish and nothing to reverse-proxy.
STOPSIGNAL SIGTERM

# Exec form, and `node` is the only binary involved -- node:*-alpine ships no curl, and
# only BusyBox wget. src/health.ts writes the gateway state that this reads.
#
# The same command works as Coolify's dashboard healthcheck (Check type CMD, Command
# `node /app/dist/healthcheck.js`), which forbids shell operators and requires the binary
# to exist in the final stage. Keeping both identical means it does not matter which one
# Coolify ends up applying.
#
# --start-period covers the gateway handshake plus the first Sheets load. 3 retries at 30s
# gives ~90s of grace, which absorbs a normal discord.js reconnect without flapping.
# HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
#  CMD ["node", "dist/healthcheck.js"]

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
