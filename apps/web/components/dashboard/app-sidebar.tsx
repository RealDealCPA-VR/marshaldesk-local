"use client"

import { useQuery } from "@tanstack/react-query"
import {
  HomeIcon,
  InboxIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Logo, ThreeDots } from "@/components/brand"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { authClient } from "@/lib/auth-client"
import { ownerAvatar } from "@/lib/avatars"
import { orpc } from "@/lib/orpc/client"
import { useTheme, type Theme } from "@/lib/theme"

type User = { name: string; email: string; imageUrl: string | null }

export function AppSidebar({ user, workspaceName }: { user: User; workspaceName: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const { theme, setTheme } = useTheme()
  const { data: open } = useQuery(
    orpc.conversations.list.queryOptions({ input: { state: "open" } }),
  )
  // Conversations that need you: waiting for a reply, or new messages in one you took over.
  const needsYou =
    open?.filter((c) => c.state === "waiting" || (c.state === "human" && c.unreadCount > 0))
      .length ?? 0

  const nav = [
    { href: "/dashboard", label: "Home", icon: HomeIcon, active: pathname === "/dashboard" },
    {
      href: "/dashboard/inbox",
      label: "Inbox",
      icon: InboxIcon,
      active: pathname.startsWith("/dashboard/inbox"),
      badge: needsYou,
    },
    {
      href: "/dashboard/settings",
      label: "Settings",
      icon: SettingsIcon,
      active: pathname.startsWith("/dashboard/settings"),
    },
  ]

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          href="/dashboard"
          className="flex items-center gap-2 px-1 py-1.5 group-data-[collapsible=icon]:px-0"
        >
          <Logo className="text-sm group-data-[collapsible=icon]:[&>span:last-child]:hidden" />
        </Link>
        <p className="truncate px-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
          {workspaceName}
        </p>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu className="gap-1">
            {nav.map((item) => (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  isActive={item.active}
                  tooltip={item.label}
                  className="h-9 gap-3"
                  render={<Link href={item.href} />}
                >
                  <item.icon className="size-[18px]" />
                  <span>{item.label}</span>
                  {item.active && (
                    <ThreeDots
                      className="ml-auto text-muted-foreground group-data-[collapsible=icon]:hidden"
                      active
                    />
                  )}
                </SidebarMenuButton>
                {item.badge ? (
                  <SidebarMenuBadge className="mr-6" title={`${item.badge} need a reply`}>
                    {item.badge}
                  </SidebarMenuBadge>
                ) : null}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="gap-3" />}>
                <Avatar className="size-8">
                  <AvatarImage src={user.imageUrl ?? ownerAvatar(user.email)} alt="" />
                  <AvatarFallback>{user.name.slice(0, 1)}</AvatarFallback>
                </Avatar>
                <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{user.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-60">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="font-normal">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {user.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {user.email}
                    </span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-xs text-muted-foreground">
                    Theme
                  </DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
                    <DropdownMenuRadioItem value="light">
                      <SunIcon /> Light
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="dark">
                      <MoonIcon /> Dark
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="system">
                      <MonitorIcon /> System
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    await authClient.signOut()
                    router.replace("/")
                    router.refresh()
                  }}
                >
                  <LogOutIcon /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
