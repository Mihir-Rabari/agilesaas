"use client";

import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";

// oauthProviderClient carries a pending MCP/OAuth authorization request through sign-in and consent.
export const authClient = createAuthClient({ plugins: [oauthProviderClient()] });
