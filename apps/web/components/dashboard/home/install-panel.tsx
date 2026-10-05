"use client"

import type { Workspace } from "@marshaldesk/shared"
import {
  CheckIcon,
  CircleIcon,
  CopyIcon,
  ExternalLinkIcon,
  MessageCircleQuestionIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useState } from "react"
import { highlight } from "sugar-high"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useTestAgent } from "../test-agent"

const PLATFORMS = [
  {
    id: "html",
    label: "Any website",
    steps: [
      "Open the HTML of every page (or the shared layout or footer template).",
      "Paste the snippet just before the closing </body> tag.",
      "Publish, then open your site. The chat button appears in the corner.",
    ],
  },
  {
    id: "wordpress",
    label: "WordPress",
    steps: [
      "Install a header-and-footer plugin such as WPCode (Plugins → Add New).",
      "Open Code Snippets → Header & Footer and paste the snippet into the Footer box.",
      "Save. Clear your caching plugin if you use one.",
    ],
  },
  {
    id: "shopify",
    label: "Shopify",
    steps: [
      "Go to Online Store → Themes → … → Edit code.",
      "Open layout/theme.liquid and paste the snippet just before </body>.",
      "Save, then preview your store.",
    ],
  },
  {
    id: "webflow",
    label: "Webflow",
    steps: [
      "Open Site settings → Custom code.",
      "Paste the snippet into Footer code.",
      "Save and publish the site.",
    ],
  },
  {
    id: "squarespace",
    label: "Squarespace",
    steps: [
      "Go to Settings → Advanced → Code Injection.",
      "Paste the snippet into Footer.",
      "Save. Code injection needs a Business plan or higher.",
    ],
  },
  {
    id: "wix",
    label: "Wix",
    steps: [
      "Go to Settings → Custom code → Add custom code.",
      "Paste the snippet, apply it to All pages, and place it in Body - end.",
      "Apply, then publish.",
    ],
  },
  {
    id: "gtm",
    label: "Google Tag Manager",
    steps: [
      "Create a new tag of type Custom HTML and paste the snippet.",
      "Trigger it on All Pages.",
      "Submit and publish the container.",
    ],
  },
] as const

export function InstallPanel({
  workspace,
  publicUrl,
  demoSiteUrl,
  development,
}: {
  workspace: Workspace
  publicUrl: string
  demoSiteUrl: string | null
  development: boolean
}) {
  const { openTestAgent } = useTestAgent()
  const [copied, setCopied] = useState(false)
  const [platform, setPlatform] = useState<(typeof PLATFORMS)[number]["id"]>("html")
  const snippet = `<script src="${publicUrl}/embed.js" data-workspace="${workspace.id}" async></script>`
  const localUrl = /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(publicUrl)
  const current = PLATFORMS.find((p) => p.id === platform)!

  async function copy() {
    await navigator.clipboard.writeText(snippet)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const checks = [
    {
      ok: workspace.setup.hasReadySource,
      label: "The agent has at least one ready source",
      hint: "Without one, the widget works as live chat and every conversation waits for you.",
    },
    {
      ok: workspace.allowedDomains.length > 0,
      label: "Your site's domain is allowed",
      hint: "Add it on the Widget tab under Allowed domains. The widget will not load on other sites.",
    },
    {
      ok: workspace.snippetInstalledAt !== null,
      label: "The widget has been seen on your site",
      hint: workspace.snippetInstalledAt
        ? `First seen ${new Date(workspace.snippetInstalledAt).toLocaleString()}.`
        : "This turns green the first time a visitor's browser loads it from an allowed domain.",
    },
  ]

  return (
    <div className="max-w-3xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Install</h2>
          <p className="text-sm text-muted-foreground">
            One line of code adds the chat button to every page of your site.
          </p>
        </div>
        <Button variant="outline" onClick={openTestAgent}>
          <MessageCircleQuestionIcon /> Test before you install
        </Button>
      </div>

      {localUrl && (
        <div
          role="note"
          className="flex gap-3 rounded-xl border border-state-waiting/50 bg-state-waiting/5 p-4 text-sm"
        >
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-state-waiting" />
          <div>
            <p className="font-medium">This snippet points at {publicUrl}</p>
            <p className="mt-0.5 text-muted-foreground">
              That address only works on this computer. Before you paste it on a public website,
              expose MarshalDesk on the internet and set PUBLIC_URL in .env (see &ldquo;Go live on
              the internet&rdquo; in the README). The snippet updates automatically.
            </p>
          </div>
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-medium">1. Copy your snippet</h3>
        <div className="overflow-hidden rounded-xl border">
          <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-1.5">
            <span className="font-mono text-xs text-muted-foreground">snippet</span>
            <Button variant={copied ? "secondary" : "default"} size="sm" onClick={copy}>
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? "Copied" : "Copy snippet"}
            </Button>
          </div>
          <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-all [--sh-class:#2563eb] [--sh-identifier:inherit] [--sh-keyword:#c026d3] [--sh-sign:#737373] [--sh-string:#16a34a] dark:[--sh-class:#60a5fa] dark:[--sh-string:#4ade80]">
            <code dangerouslySetInnerHTML={{ __html: highlight(snippet) }} />
          </pre>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-medium">2. Add it to your site</h3>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Website platform">
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={platform === p.id}
              onClick={() => setPlatform(p.id)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-sm transition-colors hover:bg-muted",
                platform === p.id && "border-foreground/30 bg-muted font-medium",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <ol className="list-decimal space-y-1.5 rounded-xl border p-4 pl-9 text-sm" role="tabpanel">
          {current.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-medium">3. Check that it is ready</h3>
        <ul className="divide-y rounded-xl border">
          {checks.map((c) => (
            <li key={c.label} className="flex gap-3 p-3 text-sm">
              {c.ok ? (
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" aria-label="Done" />
              ) : (
                <CircleIcon
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-label="Not yet"
                />
              )}
              <div>
                <p className={cn(c.ok && "text-muted-foreground")}>{c.label}</p>
                {!c.ok || c.hint.startsWith("First seen") ? (
                  <p className="mt-0.5 text-muted-foreground">{c.hint}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {development && (
          <p className="text-sm text-muted-foreground">
            Development mode: any page served from localhost can load the widget without being
            listed, and it does not count as installed.
          </p>
        )}
      </section>

      {demoSiteUrl && (
        <section className="space-y-2 rounded-xl border p-4 text-sm">
          <p className="font-medium">See it on a real-looking site first</p>
          <p className="text-muted-foreground">
            The demo store runs on a different address with your snippet already in it, just like a
            customer&apos;s site.
          </p>
          <a
            className="inline-flex items-center gap-1.5 underline underline-offset-4"
            href={`${demoSiteUrl}/?ws=${workspace.id}&app=${encodeURIComponent(publicUrl)}`}
            target="_blank"
            rel="noreferrer"
          >
            Open demo site <ExternalLinkIcon className="size-3.5" />
          </a>
        </section>
      )}
    </div>
  )
}
