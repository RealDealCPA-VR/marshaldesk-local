import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { AppSidebar } from "@/components/dashboard/app-sidebar"
import { TestAgentProvider } from "@/components/dashboard/test-agent"
import { WorkspaceRealtime } from "@/components/dashboard/workspace-realtime"
import { AppProviders } from "@/components/providers"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { getMember, getSession } from "@/lib/session"
import { avatarUrl } from "@/lib/serialize"

export const metadata: Metadata = { title: "Dashboard" }
export const dynamic = "force-dynamic"

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession()
  if (!session) redirect("/auth/sign-in?next=/dashboard")
  const member = await getMember(session.user.id)
  if (!member) redirect("/onboarding")

  const user = {
    name: member.name,
    email: session.user.email,
    // Google's picture is the photo until the member uploads one. DiceBear only as the last fallback.
    imageUrl: avatarUrl(member.avatarKey) ?? session.user.image ?? null,
  }

  return (
    <AppProviders>
      <WorkspaceRealtime workspaceId={member.workspaceId}>
        <TestAgentProvider workspaceId={member.workspaceId}>
          <SidebarProvider>
            <AppSidebar user={user} workspaceName={member.workspace.name} />
            <SidebarInset className="min-w-0">{children}</SidebarInset>
          </SidebarProvider>
        </TestAgentProvider>
      </WorkspaceRealtime>
    </AppProviders>
  )
}
