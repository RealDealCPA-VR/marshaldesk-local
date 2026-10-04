"use client"

import type { ConversationState } from "@marshaldesk/shared"
import { useQuery } from "@tanstack/react-query"
import { BellIcon, BellRingIcon } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { visitorAvatar } from "@/lib/avatars"
import { orpc } from "@/lib/orpc/client"
import { cn } from "@/lib/utils"
import { PageHeader } from "../page-header"
import { useWorkspaceRealtime } from "../workspace-realtime"
import { relativeTime, STATE_CLASS, STATE_LABEL, visitorLabel } from "./format"
import { ThreadView } from "./thread-view"

const FILTERS = [
  { value: "open", label: "Open" },
  { value: "waiting", label: "Waiting" },
  { value: "human", label: "With you" },
  { value: "ai", label: "With the agent" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" },
] as const
type Filter = (typeof FILTERS)[number]["value"]

export function InboxView() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const selected = params.get("c")
  const rawFilter = params.get("state")
  const filter: Filter = FILTERS.some((f) => f.value === rawFilter) ? (rawFilter as Filter) : "open"
  const { notificationsEnabled, enableNotifications } = useWorkspaceRealtime()

  const { data: conversations, isPending } = useQuery(
    orpc.conversations.list.queryOptions({
      input: { state: filter as ConversationState | "open" | "all" },
    }),
  )

  // Selection lives in the URL, so refresh and a shared link keep it.
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
  }

  return (
    <div className="flex h-svh flex-col">
      <PageHeader title="Inbox">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void enableNotifications()}
                aria-label={
                  notificationsEnabled
                    ? "Browser notifications are on"
                    : "Turn on browser notifications"
                }
              />
            }
          >
            {notificationsEnabled ? <BellRingIcon /> : <BellIcon />}
          </TooltipTrigger>
          <TooltipContent>
            {notificationsEnabled
              ? "Browser notifications are on"
              : "Turn on browser notifications"}
          </TooltipContent>
        </Tooltip>
      </PageHeader>
      <div className="flex min-h-0 flex-1">
        <aside
          className={cn(
            "flex w-full min-w-0 flex-col border-r md:w-80 md:shrink-0",
            selected && "hidden md:flex",
          )}
        >
          <div className="border-b p-2">
            <Select value={filter} onValueChange={(v) => setParam("state", String(v))}>
              <SelectTrigger className="w-full" aria-label="Filter conversations">
                <SelectValue>{FILTERS.find((f) => f.value === filter)?.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {FILTERS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {isPending ? (
              <div className="space-y-2 p-3">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : !conversations?.length ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                No conversations here yet.
              </p>
            ) : (
              <ul>
                {conversations.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setParam("c", c.id)}
                      className={cn(
                        "flex w-full gap-3 border-b px-3 py-3 text-left transition-colors hover:bg-muted/50",
                        selected === c.id && "bg-muted",
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- local data URI */}
                      <img
                        src={visitorAvatar(c.visitor.id)}
                        alt=""
                        className="size-9 shrink-0 rounded-full"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span
                            className={cn(
                              "truncate text-sm",
                              c.unreadCount > 0 ? "font-semibold" : "font-medium",
                            )}
                          >
                            {visitorLabel(c.visitor)}
                          </span>
                          <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                            {relativeTime(c.lastMessageAt)}
                          </span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-2">
                          <span className="truncate text-sm text-muted-foreground">
                            {c.lastMessage
                              ? c.lastMessage.role === "system"
                                ? c.lastMessage.kind === "handoff"
                                  ? "Handed off to you"
                                  : c.lastMessage.kind === "closed"
                                    ? "Closed"
                                    : "Handed back to the agent"
                                : `${c.lastMessage.role === "visitor" ? "" : c.lastMessage.role === "agent" ? "Agent: " : "You: "}${c.lastMessage.body}`
                              : "No messages"}
                          </span>
                          {c.unreadCount > 0 && (
                            <span
                              className="ml-auto size-2 shrink-0 rounded-full bg-foreground"
                              aria-label="Unread"
                            />
                          )}
                        </span>
                        <span
                          className={cn(
                            "mt-1.5 inline-flex rounded-md border px-1.5 text-[11px] leading-5",
                            STATE_CLASS[c.state],
                          )}
                        >
                          {STATE_LABEL[c.state]}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
        <section className={cn("min-w-0 flex-1", selected ? "flex" : "hidden md:flex")}>
          {selected ? (
            <ThreadView
              key={selected}
              conversationId={selected}
              onBack={() => setParam("c", null)}
            />
          ) : (
            <div className="grid flex-1 place-items-center p-6 text-sm text-muted-foreground">
              Select a conversation
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
