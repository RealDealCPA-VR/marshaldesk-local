"use client"

import type { Workspace } from "@marshaldesk/shared"
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react"
import { useState } from "react"
import { highlight } from "sugar-high"
import { Button } from "@/components/ui/button"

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
  const [copied, setCopied] = useState(false)
  const snippet = `<script src="${publicUrl}/embed.js" data-workspace="${workspace.id}" async></script>`
  const sample = `<!-- index.html -->\n<!doctype html>\n<html>\n  <body>\n    <h1>My shop</h1>\n\n    ${snippet}\n  </body>\n</html>`

  async function copy() {
    await navigator.clipboard.writeText(snippet)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Install</h2>
        <p className="text-sm text-muted-foreground">
          Paste this before the closing <code className="font-mono text-xs">&lt;/body&gt;</code> tag
          on every page of your site.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border">
        <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-1.5">
          <span className="font-mono text-xs text-muted-foreground">index.html</span>
          <Button variant="ghost" size="sm" onClick={copy}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? "Copied" : "Copy snippet"}
          </Button>
        </div>
        <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed [--sh-class:#2563eb] [--sh-identifier:inherit] [--sh-keyword:#c026d3] [--sh-sign:#737373] [--sh-string:#16a34a] dark:[--sh-class:#60a5fa] dark:[--sh-string:#4ade80]">
          <code dangerouslySetInnerHTML={{ __html: highlight(sample) }} />
        </pre>
      </div>

      <section className="space-y-2 rounded-xl border p-4 text-sm">
        <p className="font-medium">Status</p>
        <p className="text-muted-foreground">
          {workspace.snippetInstalledAt
            ? `Seen on an allowed domain on ${new Date(workspace.snippetInstalledAt).toLocaleString()}.`
            : "Not seen on a public site yet. Loading it on localhost does not count."}
        </p>
        <p className="text-muted-foreground">
          {workspace.allowedDomains.length
            ? `Allowed domains: ${workspace.allowedDomains.join(", ")}.`
            : "No allowed domains yet. Add your site's domain on the Widget tab, or the widget will not load there."}
        </p>
        {development && (
          <p className="text-muted-foreground">
            Development mode: any page served from localhost can load the widget.
          </p>
        )}
      </section>

      {demoSiteUrl && (
        <section className="space-y-2 rounded-xl border p-4 text-sm">
          <p className="font-medium">Try it on the demo site</p>
          <p className="text-muted-foreground">
            A sample business page served from a different origin, with this snippet already in it.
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
