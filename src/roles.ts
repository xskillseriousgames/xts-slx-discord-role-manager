/**
 * Discord role resolution and assignment.
 * Resolves role names to Discord role objects and assigns them to a guild member.
 */

import { GuildMember } from 'discord.js';

export interface RoleAssignmentResult {
  assigned: string[];
  alreadyHad: string[];
  notFound: string[];
  failed: { roleName: string; error: string }[];
}

/**
 * Assigns the given roles (by name) to a guild member.
 * Handles each role independently — a failure on one does not block others.
 */
export async function assignRoles(
  member: GuildMember,
  roleNames: string[],
): Promise<RoleAssignmentResult> {
  const result: RoleAssignmentResult = {
    assigned: [],
    alreadyHad: [],
    notFound: [],
    failed: [],
  };

  for (const roleName of roleNames) {
    const role = member.guild.roles.cache.find((r) => r.name === roleName);

    if (!role) {
      result.notFound.push(roleName);
      console.warn(`[roles] Role not found in guild: "${roleName}"`);
      continue;
    }

    if (member.roles.cache.has(role.id)) {
      result.alreadyHad.push(roleName);
      continue;
    }

    try {
      await member.roles.add(role);
      result.assigned.push(roleName);
      console.log(`[roles] Assigned "${roleName}" to ${member.user.tag}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result.failed.push({ roleName, error: errorMessage });
      console.error(`[roles] Failed to assign "${roleName}" to ${member.user.tag}:`, error);
    }
  }

  return result;
}
