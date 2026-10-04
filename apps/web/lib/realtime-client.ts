"use client"

import type { ClientEvent, RealtimeEvent } from "@marshaldesk/shared/realtime"
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react"

type Ticket = { url: string; token: string }

/**
 * One websocket per room. Each (re)connect fetches a fresh 60-second ticket, because a
 * browser websocket cannot set a header: the token travels in the query string.
 */
export function useRealtimeRoom(args: {
  key: string | null
  getTicket: () => Promise<Ticket>
  onEvent: (event: RealtimeEvent) => void
  onReconnect?: () => void
}) {
  const { key } = args
  // Effect events always see the latest callbacks without reconnecting the socket.
  const onEvent = useEffectEvent((event: RealtimeEvent) => args.onEvent(event))
  const getTicket = useEffectEvent(() => args.getTicket())
  const onReconnect = useEffectEvent(() => args.onReconnect?.())
  const socket = useRef<WebSocket | null>(null)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    if (!key) return
    let disposed = false
    let attempt = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let everConnected = false

    const connect = async () => {
      if (disposed) return
      try {
        const ticket = await getTicket()
        if (disposed) return
        const ws = new WebSocket(`${ticket.url}?token=${encodeURIComponent(ticket.token)}`)
        socket.current = ws
        ws.onopen = () => {
          attempt = 0
          setConnected(true)
          // Events may have been missed while offline: let the caller refetch once.
          if (everConnected) onReconnect()
          everConnected = true
        }
        ws.onmessage = (e) => {
          try {
            onEvent(JSON.parse(String(e.data)) as RealtimeEvent)
          } catch {
            /* ignore malformed frames */
          }
        }
        ws.onclose = () => {
          setConnected(false)
          if (socket.current === ws) socket.current = null
          schedule()
        }
        ws.onerror = () => ws.close()
      } catch {
        schedule()
      }
    }
    const schedule = () => {
      if (disposed) return
      const delay = Math.min(15_000, 1000 * 2 ** attempt++)
      timer = setTimeout(connect, delay)
    }
    void connect()
    return () => {
      disposed = true
      clearTimeout(timer)
      socket.current?.close()
      socket.current = null
      setConnected(false)
    }
  }, [key])

  const send = useCallback((event: ClientEvent) => {
    const ws = socket.current
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event))
  }, [])

  return { connected, send }
}

/** A short two-note chime, generated so no audio file is needed. */
export function playChime() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    const now = ctx.currentTime
    for (const [i, freq] of [880, 1320].entries()) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, now + i * 0.12)
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.12 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.25)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now + i * 0.12)
      osc.stop(now + i * 0.12 + 0.3)
    }
    setTimeout(() => void ctx.close(), 800)
  } catch {
    /* audio blocked until a user gesture: fine */
  }
}
