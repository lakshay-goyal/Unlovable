import { db } from "@repo/db";
import { expo } from "@better-auth/expo";
import * as schema from "@repo/db/schema";
import { betterAuth, type Auth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { getTrustedOrigins } from "./origins";

const baseURL = process.env.BETTER_AUTH_URL;
const secret = process.env.BETTER_AUTH_SECRET;
const googleClientId =
  process.env.GOOGLE_CLIENT_ID ?? process.env.GOOGLE_WEB_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
const githubClientId = process.env.GITHUB_CLIENT_ID;
const githubClientSecret = process.env.GITHUB_CLIENT_SECRET;

function getSocialProviders(): BetterAuthOptions["socialProviders"] {
  return {
    ...(googleClientId && googleClientSecret
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        }
      : {}),
    ...(githubClientId && githubClientSecret
      ? {
          github: {
            clientId: githubClientId,
            clientSecret: githubClientSecret,
          },
        }
      : {}),
  };
}

const authOptions: BetterAuthOptions = {
  appName: "Unlovable",
  ...(baseURL ? { baseURL } : {}),
  ...(secret ? { secret } : {}),
  trustedOrigins: getTrustedOrigins(),
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
  },
  plugins: [expo()],
  socialProviders: getSocialProviders(),
};

export const auth: Auth = betterAuth(authOptions);

export type AuthInstance = typeof auth;
export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;
