"use client"

import { MailIcon } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.7 2.3 2.4 6.6 2.4 12s4.3 9.7 9.6 9.7c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
      />
    </svg>
  )
}

export function OrContinueWith() {
  return (
    <div className="relative my-6 text-center text-sm">
      <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-border" />
      <span className="relative bg-background px-2 text-muted-foreground">or continue with</span>
    </div>
  )
}

export function SocialButtons({
  googleEnabled,
  getEmail,
  next,
  showMagicLink,
}: {
  googleEnabled: boolean
  getEmail?: () => string
  next: string
  showMagicLink?: boolean
}) {
  const [magic, setMagic] = useState<"idle" | "sending" | "sent" | "error">("idle")
  const [message, setMessage] = useState<string | null>(null)

  async function sendMagicLink() {
    const email = getEmail?.().trim() ?? ""
    if (!email) {
      setMagic("error")
      setMessage("Enter your email above first.")
      return
    }
    setMagic("sending")
    const { error } = await authClient.signIn.magicLink({ email, callbackURL: next })
    if (error) {
      setMagic("error")
      setMessage(error.message ?? "Could not send the link.")
      return
    }
    setMagic("sent")
    // Same reply for known and unknown emails, so the form does not reveal accounts.
    setMessage(`If ${email} has an account, a sign-in link is on its way. It expires in 5 minutes.`)
  }

  return (
    <div className="grid gap-2">
      {googleEnabled && (
        <Button
          variant="outline"
          className="h-10"
          onClick={() => authClient.signIn.social({ provider: "google", callbackURL: next })}
        >
          <GoogleIcon />
          Google
        </Button>
      )}
      {showMagicLink && (
        <Button
          variant="outline"
          className="h-10"
          onClick={sendMagicLink}
          disabled={magic === "sending"}
        >
          <MailIcon />
          {magic === "sending" ? "Sending link…" : "Email me a sign-in link"}
        </Button>
      )}
      {message && (
        <p
          className={
            magic === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"
          }
        >
          {message}
        </p>
      )}
    </div>
  )
}
