/**
 * Entry point — Discord client setup and message processing pipeline.
 */

import { Client, GatewayIntentBits, Message, TextChannel } from 'discord.js';
import { config } from './config';
import { messages } from './messages';
import { validateEmail } from './validator';
import { initSheetsClient, lookupEmail } from './sheets';
import { assignRoles } from './roles';
import { log, logError, censorEmail } from './logger';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
});

/** Deletes a message after the configured timeout, swallowing errors. */
function scheduleFeedbackDelete(msg: Message): void {
  setTimeout(async () => {
    try {
      await msg.delete();
    } catch {
      // Best-effort deletion — ignore errors (message may already be deleted)
    }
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
});

client.on('messageCreate', async (message: Message) => {
  // 1. Channel guard
  if (message.channel.id !== config.channelId) return;

  // 2. Bot guard
  if (message.author.bot) return;

  const channel = message.channel as TextChannel;

  // 3. Role guard — if member has roles beyond @everyone, silently delete
  const member = message.member;
  if (!member) return;

  log('message', `Received from ${message.author.tag}`);

  if (member.roles.cache.size > 1) {
    log('message', `Rejected (already has roles): ${message.author.tag}`);
    try {
      await message.delete();
    } catch {
      // Best-effort deletion
    }
    return;
  }

  // 4. Email validation
  const email = validateEmail(message.content);
  if (!email) {
    log('message', `Rejected (invalid email): ${message.author.tag}`);
    try {
      await message.delete();
    } catch {
      // Best-effort deletion
    }
    await sendFeedback(channel, messages.invalidEmail(member));
    return;
  }

  // 5. Delete user's email message (privacy first, before lookup)
  try {
    await message.delete();
  } catch {
    // Best-effort deletion
  }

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

client.login(config.discordToken);
