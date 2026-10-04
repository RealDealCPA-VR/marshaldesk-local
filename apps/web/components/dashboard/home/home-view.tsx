"use client"

import { useQuery } from "@tanstack/react-query"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { orpc } from "@/lib/orpc/client"
import { PageHeader } from "../page-header"
import { InstallPanel } from "./install-panel"
import { KnowledgePanel } from "./knowledge-panel"
import { WidgetSettings } from "./widget-settings"

const TABS = [
  { value: "widget", label: "Widget" },
  { value: "knowledge", label: "Knowledge base" },
  { value: "install", label: "Install" },
] as const
type Tab = (typeof TABS)[number]["value"]

export function HomeView(props: {
  publicUrl: string
  demoSiteUrl: string | null
  development: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const raw = params.get("tab")
  const tab: Tab = TABS.some((t) => t.value === raw) ? (raw as Tab) : "widget"
  const { data: workspace, isPending } = useQuery(orpc.workspace.get.queryOptions())

  // URL state: a refresh or a shared link keeps the selected tab.
  const setTab = (value: string) => {
    const next = new URLSearchParams(params)
    next.set("tab", value)
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
  }

  return (
    <>
      <PageHeader title="Home">
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList>
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="px-3">
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </PageHeader>
      <div className="flex-1 p-4 sm:p-6">
        {isPending || !workspace ? (
          <div className="space-y-4">
            <Skeleton className="h-8 w-60" />
            <Skeleton className="h-64 w-full max-w-2xl" />
          </div>
        ) : tab === "widget" ? (
          <WidgetSettings workspace={workspace} />
        ) : tab === "knowledge" ? (
          <KnowledgePanel workspace={workspace} />
        ) : (
          <InstallPanel workspace={workspace} {...props} />
        )}
      </div>
    </>
  )
}
