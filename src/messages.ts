/**
 * All user-facing bot messages.
 * Edit this file to change any text the bot sends — no other files need modification.
 */

import { GuildMember } from 'discord.js';

export interface Messages {
  invalidEmail: (member: GuildMember) => string;
  emailNotFound: (member: GuildMember) => string;
  roleAssigned: (member: GuildMember, roles: string[]) => string;
  alreadyVerified: (member: GuildMember) => string;
  roleNotFound: (member: GuildMember, roleName: string) => string;
  errorGeneric: (member: GuildMember) => string;
  sheetsApiError: (member: GuildMember) => string;
}

export const messages: Messages = {
  invalidEmail: (member) =>
    `<@${member.id}>, please enter a valid email address.`,

  emailNotFound: (member) =>
    `<@${member.id}>, this email is not on the approved list. Please contact an administrator if you believe this is an error.`,

  roleAssigned: (member, roles) =>
    `<@${member.id}>, you have been verified! Roles assigned: **${roles.join(', ')}**.`,

  alreadyVerified: (member) =>
    `<@${member.id}>, you are already verified.`,

  roleNotFound: (member, roleName) =>
    `<@${member.id}>, configuration error: the role "**${roleName}**" does not exist on this server. Please contact an administrator.`,

  errorGeneric: (member) =>
    `<@${member.id}>, an unexpected error occurred. Please try again later.`,

  sheetsApiError: (member) =>
    `<@${member.id}>, unable to verify your email at the moment. Please try again later.`,
};
