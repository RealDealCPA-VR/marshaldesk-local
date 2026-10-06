"use client"

import type { MemberRole } from "@marshaldesk/shared"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, CopyIcon, Loader2Icon, RotateCwIcon, UserPlusIcon, XIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ownerAvatar } from "@/lib/avatars"
import { client, orpc } from "@/lib/orpc/client"

const ROLE_LABEL: Record<MemberRole, string> = { owner: "Owner", member: "Member" }
const ROLE_HELP =
  "Members share the inbox, knowledge base and widget settings. Owners can also invite and remove people."

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {copied ? "Copied" : "Copy invite link"}
    </Button>
  )
}

export function TeamSection() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data, isPending } = useQuery(orpc.team.list.queryOptions())
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<MemberRole>("member")
  const [lastLink, setLastLink] = useState<{
    email: string
    url: string
    emailed: boolean
    error: string | null
  } | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.team.list.key() })

  const onInvited = (r: {
    invitation: { email: string }
    inviteUrl: string
    emailed: boolean
    emailError: string | null
  }) => {
    setLastLink({
      email: r.invitation.email,
      url: r.inviteUrl,
      emailed: r.emailed,
      error: r.emailError,
    })
    void refresh()
    if (r.emailed) toast.success(`Invitation emailed to ${r.invitation.email}.`)
    else
      toast.warning(
        "The invitation was created, but the email could not be sent. Share the link instead.",
      )
  }

  const invite = useMutation({
    mutationFn: () => client.team.invite({ email: email.trim(), role }),
    onSuccess: (r) => {
      setEmail("")
      onInvited(r)
    },
    onError: (err) => toast.error(err.message),
  })
  const resend = useMutation({
    mutationFn: (id: string) => client.team.resendInvite({ id }),
    onSuccess: onInvited,
    onError: (err) => toast.error(err.message),
  })
  const revoke = useMutation({
    mutationFn: (id: string) => client.team.revokeInvite({ id }),
    onSuccess: () => void refresh(),
    onError: (err) => toast.error(err.message),
  })
  const setMemberRole = useMutation({
    mutationFn: (v: { memberId: string; role: MemberRole }) => client.team.updateRole(v),
    onSuccess: () => void refresh(),
    onError: (err) => toast.error(err.message),
  })
  const remove = useMutation({
    mutationFn: (memberId: string) => client.team.removeMember({ memberId }),
    onSuccess: () => {
      void refresh()
      toast.success("Removed from the workspace.")
    },
    onError: (err) => toast.error(err.message),
  })
  const leave = useMutation({
    mutationFn: () => client.team.leave(),
    onSuccess: () => {
      router.replace("/onboarding")
      router.refresh()
    },
    onError: (err) => toast.error(err.message),
  })

  return (
    <section>
      <div className="mb-4">
        <h2 className="text-lg font-semibold tracking-tight">Team</h2>
        <p className="text-sm text-muted-foreground">
          Invite the people who answer your visitors. Everyone shares the same inbox, knowledge base
          and widget.
        </p>
      </div>

      {data?.canManage && (
        <form
          className="mb-6 rounded-xl border p-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (email.trim()) invite.mutate()
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <Field>
              <FieldLabel htmlFor="invite-email">Invite by email</FieldLabel>
              <Input
                id="invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@company.com"
              />
            </Field>
            <Select value={role} onValueChange={(v) => setRole(v as MemberRole)}>
              <SelectTrigger className="w-full sm:w-32" aria-label="Role">
                <SelectValue>{ROLE_LABEL[role]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="owner">Owner</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" disabled={!email.trim() || invite.isPending}>
              {invite.isPending ? <Loader2Icon className="animate-spin" /> : <UserPlusIcon />}
              Send invite
            </Button>
          </div>
          <FieldDescription className="mt-2">{ROLE_HELP}</FieldDescription>
          {lastLink && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-3 text-sm">
              <p className="min-w-0">
                {lastLink.emailed
                  ? `Emailed an invitation to ${lastLink.email}. You can also share the link directly; it works for 7 days.`
                  : `The email to ${lastLink.email} could not be sent${lastLink.error ? ` (${lastLink.error})` : ""}. Share this link instead; it works for 7 days.`}
              </p>
              <CopyLink url={lastLink.url} />
            </div>
          )}
        </form>
      )}

      {isPending || !data ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <>
          <ul className="divide-y rounded-xl border" aria-label="Team members">
            {data.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 p-3">
                <Avatar className="size-9">
                  <AvatarImage src={m.imageUrl ?? ownerAvatar(m.email)} alt="" />
                  <AvatarFallback>{m.name.slice(0, 1)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {m.name}{" "}
                    {m.isYou && <span className="font-normal text-muted-foreground">(you)</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                </div>
                {data.canManage && !m.isYou ? (
                  <>
                    <Select
                      value={m.role}
                      onValueChange={(v) =>
                        setMemberRole.mutate({ memberId: m.id, role: v as MemberRole })
                      }
                    >
                      <SelectTrigger className="w-28" aria-label={`Role for ${m.name}`}>
                        <SelectValue>{ROLE_LABEL[m.role]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="member">Member</SelectItem>
                        <SelectItem value="owner">Owner</SelectItem>
                      </SelectContent>
                    </Select>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${m.name}`}
                            onClick={() => {
                              if (
                                confirm(
                                  `Remove ${m.name} from the workspace? They lose access right away.`,
                                )
                              ) {
                                remove.mutate(m.id)
                              }
                            }}
                          />
                        }
                      >
                        <XIcon />
                      </TooltipTrigger>
                      <TooltipContent>Remove from workspace</TooltipContent>
                    </Tooltip>
                  </>
                ) : (
                  <Badge variant="outline">{ROLE_LABEL[m.role]}</Badge>
                )}
              </li>
            ))}
          </ul>

          {data.invitations.length > 0 && (
            <div className="mt-6">
              <h3 className="mb-2 text-sm font-medium">Pending invitations</h3>
              <ul className="divide-y rounded-xl border" aria-label="Pending invitations">
                {data.invitations.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{inv.email}</p>
                      <p className="text-xs text-muted-foreground">
                        {ROLE_LABEL[inv.role]} ·{" "}
                        {inv.expired
                          ? "Expired"
                          : `Expires ${new Date(inv.expiresAt).toLocaleDateString()}`}
                        {inv.invitedByName ? ` · Invited by ${inv.invitedByName}` : ""}
                      </p>
                    </div>
                    {data.canManage && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => resend.mutate(inv.id)}
                          disabled={resend.isPending}
                        >
                          <RotateCwIcon /> {inv.expired ? "Renew" : "Resend"}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => revoke.mutate(inv.id)}>
                          Withdraw
                        </Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 p-4 text-sm">
            <p className="text-muted-foreground">
              Leave this workspace. You lose access to its inbox and settings, and can create or
              join another.
            </p>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (confirm("Leave this workspace?")) leave.mutate()
              }}
              disabled={leave.isPending}
            >
              Leave workspace
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
