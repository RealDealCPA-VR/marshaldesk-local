"use client"

import { RotateCcwIcon } from "lucide-react"
import { createContext, useCallback, useContext, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useWorkspaceRealtime } from "./workspace-realtime"

// "Test your agent": the real widget, running inline on the dashboard's own origin.
// Conversations from here are real, so they also appear in the inbox.

type Ctx = { openTestAgent: () => void }
const TestAgentContext = createContext<Ctx | null>(null)

export function useTestAgent() {
  const ctx = useContext(TestAgentContext)
  if (!ctx) throw new Error("useTestAgent must be used inside TestAgentProvider")
  return ctx
}

export function TestAgentProvider({
  workspaceId,
  children,
}: {
  workspaceId: string
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(0)
  const openTestAgent = useCallback(() => setOpen(true), [])
  const { setVisitorAlertsMuted } = useWorkspaceRealtime()

  // While you test, you are the visitor: no chimes or "new message" toasts for your own messages.
  useEffect(() => {
    setVisitorAlertsMuted(open)
    return () => setVisitorAlertsMuted(false)
  }, [open, setVisitorAlertsMuted])

  // Escape inside the test chat (focus is in the iframe) closes the panel.
  useEffect(() => {
    if (!open) return
    const onMessage = (e: MessageEvent) => {
      if (
        e.origin === window.location.origin &&
        e.data?.source === "marshaldesk" &&
        e.data.type === "close"
      ) {
        setOpen(false)
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [open])

  // Start over: forget the test visitor, so the next message opens a fresh conversation.
  function startOver() {
    try {
      window.localStorage.removeItem(`md:vt:${workspaceId}`)
    } catch {
      /* storage blocked: a reload still starts a new conversation after close */
    }
    setSession((n) => n + 1)
  }

  const src =
    typeof window === "undefined"
      ? ""
      : `/widget/${workspaceId}?mode=inline&origin=${encodeURIComponent(window.location.origin)}&page=${encodeURIComponent("Dashboard test chat")}`

  return (
    <TestAgentContext.Provider value={{ openTestAgent }}>
      {children}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b">
            <SheetTitle>Test your agent</SheetTitle>
            <SheetDescription>
              This is your real widget. Ask what your visitors would ask. These conversations also
              appear in your inbox, marked &ldquo;Dashboard test chat&rdquo;.
            </SheetDescription>
            <div>
              <Button variant="outline" size="sm" onClick={startOver}>
                <RotateCcwIcon /> Start over
              </Button>
            </div>
          </SheetHeader>
          {open && (
            <iframe
              key={session}
              src={src}
              title="Test your agent"
              className="min-h-0 w-full flex-1 border-0 bg-white"
            />
          )}
        </SheetContent>
      </Sheet>
    </TestAgentContext.Provider>
  )
}
