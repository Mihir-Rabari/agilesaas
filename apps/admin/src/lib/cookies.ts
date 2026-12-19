/** Distinct from the web app so a shared host (localhost) never mixes the two sessions. */
export const ADMIN_COOKIE_PREFIX = "agilesaas-admin";

export const ADMIN_SESSION_COOKIES = [
  `${ADMIN_COOKIE_PREFIX}.session_token`,
  `__Secure-${ADMIN_COOKIE_PREFIX}.session_token`,
];
