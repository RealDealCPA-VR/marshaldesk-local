"use client"

import { useCallback, useSyncExternalStore } from "react"
import { THEME_KEY } from "./theme-script"

// Light, dark or system for the dashboard. The class is applied before paint by
// THEME_SCRIPT in the root layout, so there is no flash and no client-rendered script tag.

export type Theme = "light" | "dark" | "system"

const listeners = new Set<() => void>()

function readTheme(): Theme {
  try {
    return (localStorage.getItem(THEME_KEY) as Theme | null) ?? "system"
  } catch {
    return "system"
  }
}

function apply(theme: Theme) {
  const dark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.classList.toggle("dark", dark)
}

function subscribe(onChange: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)")
  const sync = () => {
    apply(readTheme())
    onChange()
  }
  listeners.add(onChange)
  mq.addEventListener("change", sync)
  window.addEventListener("storage", sync)
  return () => {
    listeners.delete(onChange)
    mq.removeEventListener("change", sync)
    window.removeEventListener("storage", sync)
  }
}

const isDark = () => document.documentElement.classList.contains("dark")

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "system" as Theme)
  const dark = useSyncExternalStore(subscribe, isDark, () => false)

  const setTheme = useCallback((next: Theme) => {
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      /* storage blocked: applies for this page only */
    }
    apply(next)
    for (const fn of listeners) fn()
  }, [])

  return { theme, resolvedTheme: dark ? ("dark" as const) : ("light" as const), setTheme }
}
