"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { authClient } from "@/lib/auth-client"

export function OtpStep({ email, next }: { email: string; next: string }) {
  const router = useRouter()
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [resent, setResent] = useState(false)

  async function verify(value = code) {
    if (value.length !== 6) return
    setPending(true)
    setError(null)
    const { error } = await authClient.emailOtp.verifyEmail({ email, otp: value })
    if (error) {
      setPending(false)
      setError(error.message ?? "That code did not work. Check it and try again.")
      return
    }
    router.replace(next)
    router.refresh()
  }

  async function resend() {
    setResent(false)
    await authClient.emailOtp.sendVerificationOtp({ email, type: "email-verification" })
    setResent(true)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
        <p className="text-sm text-muted-foreground">
          We sent a 6-digit code to <span className="text-foreground">{email}</span>.
        </p>
      </div>
      <InputOTP
        maxLength={6}
        value={code}
        onChange={(v) => {
          setCode(v)
          if (v.length === 6) void verify(v)
        }}
        autoFocus
        inputMode="numeric"
        aria-invalid={Boolean(error)}
      >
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
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button
        className="h-10 w-full"
        disabled={pending || code.length !== 6}
        onClick={() => verify()}
      >
        {pending ? "Verifying…" : "Verify email"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {resent ? (
          "A new code is on its way."
        ) : (
          <button
            type="button"
            className="underline underline-offset-4 hover:text-foreground"
            onClick={resend}
          >
            Send a new code
          </button>
        )}
      </p>
    </div>
  )
}
