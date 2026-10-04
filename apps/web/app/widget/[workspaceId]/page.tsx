import type { Metadata } from "next"
import { WidgetApp } from "@/components/widget/widget-app"

export const metadata: Metadata = { title: "Chat", robots: { index: false } }

// Rendered inside the iframe that embed.js creates. The frame-ancestors CSP from proxy.ts
// keeps it from rendering on a domain that is not allowed.
export default async function WidgetPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params
  return <WidgetApp workspaceId={workspaceId} />
}
