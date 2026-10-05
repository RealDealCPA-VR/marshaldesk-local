"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { authClient } from "@/lib/auth-client"
import { PasswordInput } from "./password-input"

/** Forgot password: email -> 6-digit code + new password -> signed in. */
export function ResetPassword({
  initialEmail,
  next,
  onBack,
}: {
  initialEmail: string
  next: string
  onBack: () => void
}) {
  const router = useRouter()
  const [step, setStep] = useState<"email" | "code">("email")
  const [email, setEmail] = useState(initialEmail)
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function requestCode(e?: React.FormEvent) {
    e?.preventDefault()
    if (!email.trim()) return
    setPending(true)
    setError(null)
    // Same response whether or not the account exists, so the form does not reveal accounts.
    await authClient.emailOtp.requestPasswordReset({ email: email.trim() })
    setPending(false)
    setStep("code")
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) {
      setError("Use at least 8 characters.")
      return
    }
    setPending(true)
    setError(null)
    const { error } = await authClient.emailOtp.resetPassword({
      email: email.trim(),
      otp: code,
      password,
    })
    if (error) {
      setPending(false)
      setError(error.message ?? "That code did not work. Request a new one and try again.")
      return
    }
    const signIn = await authClient.signIn.email({ email: email.trim(), password })
    if (signIn.error) {
      setPending(false)
      onBack()
      return
    }
    router.replace(next)
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
        <p className="text-sm text-muted-foreground">
          {step === "email" ? (
            "We will email you a 6-digit code."
          ) : (
            <>
              If <span className="text-foreground">{email}</span> has an account, a code is on its
              way.
            </>
          )}
        </p>
      </div>

      {step === "email" ? (
        <form onSubmit={requestCode} className="space-y-4">
          <Field>
            <FieldLabel htmlFor="reset-email">Email</FieldLabel>
            <Input
              id="reset-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="h-10"
              autoFocus
            />
          </Field>
          <Button
            type="submit"
            className="glow-primary h-10 w-full"
            disabled={pending || !email.trim()}
          >
            {pending ? "Sending…" : "Send code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={reset} className="space-y-4">
          <Field>
            <FieldLabel>Code</FieldLabel>
            <InputOTP maxLength={6} value={code} onChange={setCode} autoFocus inputMode="numeric">
              <InputOTPGroup className="w-full justify-between gap-2">
                {Array.from({ length: 6 }, (_, i) => (
                  <InputOTPSlot
                    key={i}
                    index={i}
                    className="size-11 rounded-lg border text-base first:rounded-lg last:rounded-lg"
                  />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </Field>
          <Field>
            <FieldLabel htmlFor="new-password">New password</FieldLabel>
            <PasswordInput
              id="new-password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="h-10"
            />
            <FieldDescription>At least 8 characters.</FieldDescription>
          </Field>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button
            type="submit"
            className="glow-primary h-10 w-full"
            disabled={pending || code.length !== 6 || !password}
          >
            {pending ? "Saving…" : "Set new password and sign in"}
          </Button>
          <button
            type="button"
            onClick={() => void requestCode()}
            className="w-full text-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Send a new code
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={onBack}
        className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
      >
        Back to sign in
      </button>
    </div>
  )
}
