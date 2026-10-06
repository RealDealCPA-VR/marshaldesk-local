"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { authClient } from "@/lib/auth-client"
import { OtpStep } from "./otp-step"
import { PasswordInput } from "./password-input"
import { OrContinueWith, SocialButtons } from "./social-buttons"

const schema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters").max(128),
})

export function SignUpForm({
  googleEnabled,
  next = "/onboarding",
  initialEmail = "",
}: {
  googleEnabled: boolean
  next?: string
  initialEmail?: string
}) {
  const [error, setError] = useState<string | null>(null)
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: initialEmail, password: "" },
  })

  async function onSubmit(values: z.infer<typeof schema>) {
    setError(null)
    const { error } = await authClient.signUp.email({ ...values, callbackURL: next })
    if (error) {
      setError(
        error.code === "USER_ALREADY_EXISTS"
          ? "An account with this email already exists. Sign in instead."
          : (error.message ?? "Sign-up failed."),
      )
      return
    }
    setVerifyEmail(values.email)
  }

  if (verifyEmail) return <OtpStep email={verifyEmail} next={next} />

  return (
    <div>
      <div className="mb-6 space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
        <p className="text-sm text-muted-foreground">
          One workspace, your widget, your knowledge base.
        </p>
      </div>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FieldGroup className="gap-4">
          <Field data-invalid={Boolean(form.formState.errors.name)}>
            <FieldLabel htmlFor="name">Name</FieldLabel>
            <Input
              id="name"
              autoComplete="name"
              placeholder="Jane Doe"
              className="h-10"
              {...form.register("name")}
            />
            <FieldError errors={[form.formState.errors.name]} />
          </Field>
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
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              className="h-10"
              {...form.register("password")}
            />
            <FieldDescription>At least 8 characters.</FieldDescription>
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
            {form.formState.isSubmitting ? "Creating account…" : "Create account"}
          </Button>
        </FieldGroup>
      </form>
      {googleEnabled && (
        <>
          <OrContinueWith />
          <SocialButtons googleEnabled next={next} />
        </>
      )}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={`/auth/sign-in?next=${encodeURIComponent(next)}${initialEmail ? `&email=${encodeURIComponent(initialEmail)}` : ""}`}
          className="text-foreground underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </div>
  )
}
