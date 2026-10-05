import "server-only"
import { db } from "@marshaldesk/db"
import { betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { nextCookies } from "better-auth/next-js"
import { emailOTP, magicLink } from "better-auth/plugins"
import { googleAuthEnabled, isDevelopment, publicUrl } from "./env"
import { codeEmail, sendMail } from "./mail"

// Self-hosted Better Auth. The local stand-in for Neon Auth (managed Better Auth).
// Email and password with a verification code, magic link for existing accounts,
// Google when GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are set.

function trustedOrigins() {
  const origins = new Set([publicUrl()])
  for (const o of (process.env.AUTH_TRUSTED_ORIGINS ?? "").split(","))
    if (o.trim()) origins.add(o.trim())
  if (isDevelopment()) {
    origins.add("http://localhost:8080")
    origins.add("http://localhost:3001")
    origins.add("http://127.0.0.1:8080")
  }
  return [...origins]
}

export const auth = betterAuth({
  baseURL: publicUrl(),
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: trustedOrigins(),
  database: prismaAdapter(db, { provider: "postgresql" }),
  advanced: {
    // Do not store raw IP addresses.
    ipAddress: { disableIpTracking: true },
    useSecureCookies: publicUrl().startsWith("https://"),
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    // Sign-up and sign-in share the same rule, so they never diverge.
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  emailVerification: {
    autoSignInAfterVerification: true,
  },
  socialProviders: googleAuthEnabled()
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID!,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        },
      }
    : undefined,
  account: {
    // Same email through Google joins the existing account and workspace.
    accountLinking: { enabled: true, trustedProviders: ["google", "email-password"] },
  },
  session: {
    cookieCache: { enabled: true, maxAge: 60 },
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 600,
      sendVerificationOnSignUp: true,
      overrideDefaultEmailVerification: true,
      disableSignUp: true,
      async sendVerificationOTP({ email, otp, type }) {
        const purpose =
          type === "email-verification"
            ? "verification"
            : type === "forget-password"
              ? "password reset"
              : type === "sign-in"
                ? "sign-in"
                : "security"
        await sendMail({ to: email, ...codeEmail(otp, purpose) })
      },
    }),
    magicLink({
      expiresIn: 300,
      // Never create an account from an unknown magic-link email.
      disableSignUp: true,
      async sendMagicLink({ email, url }) {
        // disableSignUp blocks account creation on verify, but would still send the email.
        // Unknown addresses get nothing; the API response is identical either way.
        const existing = await db.user.findUnique({
          where: { email: email.toLowerCase() },
          select: { id: true },
        })
        if (!existing) return
        await sendMail({
          to: email,
          subject: "Your MarshalDesk sign-in link",
          text: `Sign in to MarshalDesk: ${url}\n\nThis link expires in 5 minutes.`,
          html: `<div style="font-family:system-ui,sans-serif;font-size:15px"><p><a href="${url}">Sign in to MarshalDesk</a></p><p style="color:#555">This link expires in 5 minutes.</p></div>`,
        })
      },
    }),
    nextCookies(),
  ],
})

export type AuthSession = typeof auth.$Infer.Session
