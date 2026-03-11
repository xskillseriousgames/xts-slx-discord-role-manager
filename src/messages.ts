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
    `<@${member.id}>, por favor digite um endereço de e-mail válido.`,

  emailNotFound: (member) =>
    `<@${member.id}>, não identificamos este e-mail. Por favor digite o e-mail a qual você realizou a sua inscrição ou o e-mail passado para a organização. Por favor avise a organização se você acredita que seja um erro.`,

  roleAssigned: (member, roles) =>
    `<@${member.id}>, seja bem-vindo! Seus cargos são: **${roles.join(', ')}**.`,

  alreadyVerified: (member) =>
    `<@${member.id}>, você já está verificado.`,

  roleNotFound: (member, roleName) =>
    `<@${member.id}>, houve um problema: o cargo "**${roleName}**" não existe no servidor. Se persistir o problema, avise os organizadores.`,

  errorGeneric: (member) =>
    `<@${member.id}>, um erro inesperado aconteceu. Tente mais tarde. Se persistir o problema, avise os organizadores.`,

  sheetsApiError: (member) =>
    `<@${member.id}>, não foi possível verificar seu e-mail. Tente mais tarde. Se persistir o problema, avise os organizadores.`,
};
