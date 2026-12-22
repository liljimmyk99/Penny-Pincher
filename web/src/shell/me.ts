import type { Schemas } from "../api";

/**
 * What the shell calls the signed-in user: their display name, else their username.
 * @param me - The signed-in user, or undefined until it loads.
 * @returns The name, or "Your account" while there is none.
 */
export function displayName(me: Schemas["Me"] | undefined): string {
  return me?.display_name?.trim() || me?.username || "Your account";
}

/**
 * Whether to show the admin entries. The API checks the role itself.
 * @param me - The signed-in user, or undefined until it loads.
 * @returns True for an admin.
 */
export const isAdmin = (me: Schemas["Me"] | undefined) => me?.role === "admin";
