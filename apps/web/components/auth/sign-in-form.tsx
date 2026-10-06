"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { authClient } from "@/lib/auth-client"
import { OtpStep } from "./otp-step"
import { PasswordInput } from "./password-input"
import { ResetPassword } from "./reset-password"
import { OrContinueWith, SocialButtons } from "./social-buttons"

// Same password rule as sign-up, so the two never diverge.
const schema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Passwords are at least 8 characters"),
})

export function SignInForm({
  googleEnabled,
  next,
  initialEmail = "",
}: {
  googleEnabled: boolean
  next: string
  initialEmail?: string
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: initialEmail, password: "" },
  })

  async function onSubmit(values: z.infer<typeof schema>) {
    setError(null)
    const { error } = await authClient.signIn.email({ ...values, callbackURL: next })
    if (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") {
        await authClient.emailOtp.sendVerificationOtp({
          email: values.email,
          type: "email-verification",
        })
        setVerifyEmail(values.email)
        return
      }
      setError(
        error.code === "INVALID_EMAIL_OR_PASSWORD"
          ? "Email or password is incorrect."
          : (error.message ?? "Sign-in failed."),
      )
      return
    }
    router.replace(next)
    router.refresh()
  }

  if (verifyEmail) return <OtpStep email={verifyEmail} next={next} />
  if (resetting) {
    return (
      <ResetPassword
        initialEmail={form.getValues("email")}
        next={next}
        onBack={() => setResetting(false)}
      />
    )
  }

  return (
    <div>
      <div className="mb-6 space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="text-sm text-muted-foreground">Sign in to your workspace.</p>
      </div>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FieldGroup className="gap-4">
          <Field data-invalid={Boolean(form.formState.errors.email)}>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              className="h-10"
              {...form.register("email")}
            />
            <FieldError errors={[form.formState.errors.email]} />
          </Field>
          <Field data-invalid={Boolean(form.formState.errors.password)}>
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <button
                type="button"
                onClick={() => setResetting(true)}
                className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              placeholder="Your password"
              className="h-10"
              {...form.register("password")}
            />
            <FieldError errors={[form.formState.errors.password]} />
          </Field>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button
            type="submit"
            className="glow-primary h-10"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
        </FieldGroup>
      </form>
      <OrContinueWith />
      <SocialButtons
        googleEnabled={googleEnabled}
        next={next}
        showMagicLink
        getEmail={() => form.getValues("email")}
      />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link
          href={`/auth/sign-up${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}${initialEmail ? `&email=${encodeURIComponent(initialEmail)}` : ""}` : ""}`}
          className="text-foreground underline underline-offset-4"
        >
          Create an account
        </Link>
      </p>
    </div>
  )
}
