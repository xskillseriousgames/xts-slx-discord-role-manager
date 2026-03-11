/**
 * All user-facing bot messages.
 * Edit this file to change any text the bot sends — no other files need modification.
 */

export interface Messages {
  invalidEmail: string;
  emailNotFound: string;
  roleAssigned: (roles: string[]) => string;
  alreadyVerified: string;
  roleNotFound: (roleName: string) => string;
  errorGeneric: string;
  sheetsApiError: string;
}

export const messages: Messages = {
  invalidEmail:
    'Please enter a valid email address.',

  emailNotFound:
    'This email is not on the approved list. Please contact an administrator if you believe this is an error.',

  roleAssigned: (roles: string[]) =>
    `You have been verified! Roles assigned: **${roles.join(', ')}**.`,

  alreadyVerified:
    'You are already verified.',

  roleNotFound: (roleName: string) =>
    `Configuration error: the role "**${roleName}**" does not exist on this server. Please contact an administrator.`,

  errorGeneric:
    'An unexpected error occurred. Please try again later.',

  sheetsApiError:
    'Unable to verify your email at the moment. Please try again later.',
};
