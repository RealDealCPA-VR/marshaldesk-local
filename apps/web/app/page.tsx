import Link from "next/link"
import { Logo } from "@/components/brand"
import { MobileNav } from "@/components/marketing/mobile-nav"
import { SessionButton } from "@/components/marketing/session-button"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// Honest numbers only: every stat is something the product actually does.
const stats = [
  {
    value: "0.5",
    label: "Minimum match before the agent answers. Below it, you get the conversation.",
  },
  { value: "3", label: "Source formats: PDF, Markdown and plain text, plus pasted text." },
  { value: "0", label: "Raw IP addresses stored. Visitors stay anonymous." },
]

export default function HomePage() {
  return (
    <main className="surface-marketing relative isolate flex min-h-svh flex-col overflow-hidden">
      <div aria-hidden className="backdrop-field absolute inset-0 -z-10" />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(transparent_0%,oklch(0.13_0_0/0.85)_75%)]"
      />

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" aria-label="MarshalDesk home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-1 sm:flex">
          <a href="#how" className={buttonVariants({ variant: "ghost" })}>
            How it works
          </a>
          <SessionButton />
        </nav>
        <MobileNav />
      </header>

      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        <p className="animate-reveal mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-border bg-background/40 px-3 py-1 text-sm text-muted-foreground backdrop-blur">
          Live chat plus an agent that knows its limits
        </p>
        <h1
          className="animate-reveal max-w-4xl font-display text-[2.6rem] leading-[1.02] text-balance sm:text-6xl lg:text-7xl"
          style={{ animationDelay: "60ms" }}
        >
          Stop living in your support inbox.
        </h1>
        <p
          className="animate-reveal mt-6 max-w-xl text-lg text-pretty text-muted-foreground"
          style={{ animationDelay: "120ms" }}
        >
          MarshalDesk answers your visitors from your own documents. When the answer is not in them,
          it hands the conversation to you instead of guessing.
        </p>
        <div
          className="animate-reveal mt-8 flex flex-wrap items-center gap-3"
          style={{ animationDelay: "180ms" }}
        >
          <Link
            href="/auth/sign-up"
            className={cn(buttonVariants({ size: "lg" }), "glow-primary h-11 px-5 text-base")}
          >
            Get started
          </Link>
          <a
            href="#how"
            className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-11 px-4 text-base")}
          >
            How it works
          </a>
        </div>
      </section>

      <section id="how" className="mx-auto w-full max-w-6xl px-4 pb-10 sm:px-6">
        <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
          {stats.map((s) => (
            <div key={s.value + s.label} className="bg-background/70 p-5 backdrop-blur">
              <dt className="font-display text-3xl">{s.value}</dt>
              <dd className="mt-2 text-sm text-muted-foreground">{s.label}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  )
}
