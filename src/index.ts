/**
 * Entry point — Discord client setup and message processing pipeline.
 */

import { Client, GatewayIntentBits, Message, TextChannel } from 'discord.js';
import { config } from './config';
import { messages } from './messages';
import { validateEmail } from './validator';
import { initSheetsClient, lookupEmail } from './sheets';
import { assignRoles } from './roles';
import { startHeartbeat, stopHeartbeat } from './health';
import { log, logError, censorEmail } from './logger';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
});

/**
 * Discord error codes that are expected during a best-effort delete and not worth
 * logging: 10008 Unknown Message (already deleted), 10003 Unknown Channel.
 */
const EXPECTED_DELETE_CODES: ReadonlySet<number> = new Set([10008, 10003]);

/**
 * Deletes a message, best-effort: the error never propagates, so the pipeline keeps
 * going. It IS logged, with the Discord error code, because a silently swallowed delete
 * looks exactly like a bot that was never running — which makes "the message wasn't
 * deleted" impossible to diagnose from the logs.
 */
async function deleteMessageBestEffort(msg: Message, what: string): Promise<void> {
  try {
    await msg.delete();
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'number' && EXPECTED_DELETE_CODES.has(code)) return;
    logError('message', `Could not delete ${what} (Discord code ${String(code)})`, error);
  }
}

/** Deletes a message after the configured timeout, best-effort. */
function scheduleFeedbackDelete(msg: Message): void {
  setTimeout(() => {
    void deleteMessageBestEffort(msg, 'feedback message');
  }, config.feedbackDeleteSeconds * 1000);
}

/** Sends a feedback message in the channel and schedules its auto-deletion. */
async function sendFeedback(channel: TextChannel, text: string): Promise<void> {
  try {
    const feedback = await channel.send(text);
    scheduleFeedbackDelete(feedback);
  } catch (error) {
    logError('bot', 'Failed to send feedback', error);
  }
}

client.once('clientReady', async () => {
  log('bot', `Bot is online as ${client.user?.tag}`);

  // Validate configured channel
  try {
    const channel = await client.channels.fetch(config.channelId);
    if (!channel || !channel.isTextBased()) {
      logError('bot', `Channel ${config.channelId} not found or is not a text channel — exiting`);
      process.exit(1);
    }
    log('bot', `Channel verified: #${'name' in channel ? channel.name : config.channelId}`);
  } catch (error) {
    logError('bot', `Failed to fetch channel ${config.channelId} — exiting`, error);
    process.exit(1);
  }

  try {
    await initSheetsClient();
    log('bot', 'Google Sheets client initialized');
  } catch (error) {
    logError('bot', 'Failed to initialize Google Sheets client — exiting', error);
    process.exit(1);
  }

  // Started last, so the container only reports healthy once startup fully succeeded.
  startHeartbeat(client);
});

client.on('messageCreate', async (message: Message) => {
  // 1. Channel guard
  if (message.channel.id !== config.channelId) return;

  // 2. Bot guard
  if (message.author.bot) return;

  const channel = message.channel as TextChannel;

  // 3. Member guard — need a GuildMember to read/assign roles
  const member = message.member;
  if (!member) return;

  log('message', `Received from ${message.author.tag}`);

  // 4. Email validation
  const email = validateEmail(message.content);
  if (!email) {
    log('message', `Rejected (invalid email): ${message.author.tag}`);
    await deleteMessageBestEffort(message, `invalid-email message from ${message.author.tag}`);
    await sendFeedback(channel, messages.invalidEmail(member));
    return;
  }

  // 5. Delete user's email message (privacy first, before lookup)
  await deleteMessageBestEffort(message, `email message from ${message.author.tag}`);

  // 6. Spreadsheet lookup
  let roleNames: string[] | null;
  try {
    roleNames = lookupEmail(email);
  } catch (error) {
    logError('message', `Sheets lookup error for ${censorEmail(email)}`, error);
    await sendFeedback(channel, messages.sheetsApiError(member));
    return;
  }

  if (!roleNames) {
    log('message', `Email not found: ${censorEmail(email)} from ${message.author.tag}`);
    await sendFeedback(channel, messages.emailNotFound(member));
    return;
  }

  // 7. Role assignment
  const result = await assignRoles(member, roleNames);

  // 8. Send feedback based on result
  if (result.assigned.length > 0) {
    log('message', `Accepted: ${censorEmail(email)} from ${message.author.tag} → roles: ${result.assigned.join(', ')}`);
    await sendFeedback(channel, messages.roleAssigned(member, result.assigned));
  } else if (result.alreadyHad.length > 0 && result.notFound.length === 0 && result.failed.length === 0) {
    log('message', `Already verified: ${censorEmail(email)} from ${message.author.tag} → roles: ${result.alreadyHad.join(', ')}`);
    await sendFeedback(channel, messages.alreadyVerified(member));
  }

  for (const roleName of result.notFound) {
    await sendFeedback(channel, messages.roleNotFound(member, roleName));
  }

  if (result.failed.length > 0) {
    await sendFeedback(channel, messages.errorGeneric(member));
  }
});

// Global error handler
process.on('unhandledRejection', (error) => {
  logError('bot', 'Unhandled promise rejection', error);
});

// Graceful shutdown. dumb-init forwards SIGTERM from `docker stop`, and Node's default
// action would already terminate; handling it ourselves closes the gateway connection
// cleanly, removes the heartbeat file, and exits 0 instead of 143.
//
// `client.destroy()` returns a Promise in discord.js v14, so the exit must be chained.
// Pending scheduleFeedbackDelete timers are dropped either way — waiting for them would
// mean blocking for up to FEEDBACK_DELETE_SECONDS.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    log('bot', `Received ${signal} — shutting down`);
    stopHeartbeat();
    void client.destroy().finally(() => process.exit(0));
  });
}

client.login(config.discordToken);
