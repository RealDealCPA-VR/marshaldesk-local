"use client"

import { useQuery } from "@tanstack/react-query"
import { MessageCircleQuestionIcon } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { orpc } from "@/lib/orpc/client"
import { PageHeader } from "../page-header"
import { useTestAgent } from "../test-agent"
import { InstallPanel } from "./install-panel"
import { KnowledgePanel } from "./knowledge-panel"
import { SetupChecklist, SystemAlerts } from "./setup-checklist"
import { WidgetSettings } from "./widget-settings"

// Tabs in the order you set things up: teach the agent, style the widget, install it.
const TABS = [
  { value: "knowledge", label: "Knowledge base" },
  { value: "widget", label: "Widget" },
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
  const { openTestAgent } = useTestAgent()
  const { data: workspace, isPending } = useQuery(orpc.workspace.get.queryOptions())
  const raw = params.get("tab")
  // A new workspace starts where the work starts: the knowledge base.
  const fallback: Tab = workspace && workspace.readySourceCount === 0 ? "knowledge" : "widget"
  const tab: Tab = TABS.some((t) => t.value === raw) ? (raw as Tab) : fallback

  // URL state: a refresh or a shared link keeps the selected tab.
  const setTab = useCallback(
    (value: string) => {
      const next = new URLSearchParams(params)
      next.set("tab", value)
      router.replace(`${pathname}?${next.toString()}`, { scroll: false })
    },
    [params, pathname, router],
  )

  // Pin the starting tab in the URL, so it does not jump away when the first source turns ready.
  useEffect(() => {
    if (workspace && !raw) setTab(fallback)
  }, [workspace, raw, fallback, setTab])

  return (
    <>
      <PageHeader title="Home">
        <Button variant="outline" size="sm" onClick={openTestAgent}>
          <MessageCircleQuestionIcon /> Test your agent
        </Button>
      </PageHeader>
      <div className="flex-1 space-y-6 p-4 sm:p-6">
        {isPending || !workspace ? (
          <div className="space-y-4">
            <Skeleton className="h-8 w-60" />
            <Skeleton className="h-64 w-full max-w-2xl" />
          </div>
        ) : (
          <>
            <SystemAlerts />
            <SetupChecklist workspace={workspace} goToTab={setTab} />
            <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
              <TabsList className="max-w-full overflow-x-auto">
                {TABS.map((t) => (
                  <TabsTrigger key={t.value} value={t.value} className="px-3">
                    {t.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {tab === "widget" ? (
              <WidgetSettings workspace={workspace} />
            ) : tab === "knowledge" ? (
              <KnowledgePanel workspace={workspace} />
            ) : (
              <InstallPanel workspace={workspace} {...props} />
            )}
          </>
        )}
      </div>
    </>
  )
}
