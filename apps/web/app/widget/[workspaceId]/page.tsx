import type { Metadata } from "next"
import { WidgetApp } from "@/components/widget/widget-app"

export const metadata: Metadata = { title: "Chat", robots: { index: false } }

// Rendered inside the iframe that embed.js creates. The frame-ancestors CSP from proxy.ts
// keeps it from rendering on a domain that is not allowed.
export default async function WidgetPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<{ mode?: string }>
}) {
  const { workspaceId } = await params
  const { mode } = await searchParams
  // mode=inline: an always-open panel, used by the dashboard's "Test your agent".
  return <WidgetApp workspaceId={workspaceId} inline={mode === "inline"} />
}
