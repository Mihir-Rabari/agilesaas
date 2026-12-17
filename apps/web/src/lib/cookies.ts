/** Better Auth session cookie names (plain and __Secure- prefixed). */
export const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

export function hasSessionCookie(has: (name: string) => boolean): boolean {
  return SESSION_COOKIES.some(has);
}
