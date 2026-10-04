// embed.js: the only file a business puts on its site.
//   <script src="https://YOUR-MARSHALDESK/embed.js" data-workspace="WORKSPACE_ID" async></script>
// It creates one iframe. Everything else (UI, storage, network) lives inside that iframe,
// isolated from the host page. Bundled by esbuild to public/embed.js.

type HostMessage = {
  source: "marshaldesk"
  type: "ready" | "blocked" | "resize"
  open?: boolean
  position?: "left" | "right"
}

declare global {
  interface Window {
    __marshaldesk?: { open: () => void }
  }
}

;(function () {
  if (window.__marshaldesk) return
  const script =
    (document.currentScript as HTMLScriptElement | null) ??
    (document.querySelector("script[data-workspace][src*='embed.js']") as HTMLScriptElement | null)
  const workspaceId = script?.dataset.workspace
  if (!script || !workspaceId) {
    console.warn("[MarshalDesk] embed.js needs a data-workspace attribute.")
    return
  }
  const base = new URL(script.src).origin

  const src = new URL(`${base}/widget/${encodeURIComponent(workspaceId)}`)
  src.searchParams.set("origin", window.location.origin)
  src.searchParams.set("page", window.location.href)

  const frame = document.createElement("iframe")
  frame.src = src.toString()
  frame.title = "Chat"
  frame.setAttribute("allowtransparency", "true")
  frame.setAttribute("allow", "autoplay")
  const closed = { width: "96px", height: "96px" }
  Object.assign(frame.style, {
    position: "fixed",
    bottom: "0",
    right: "0",
    width: closed.width,
    height: closed.height,
    border: "0",
    background: "transparent",
    colorScheme: "normal",
    zIndex: "2147483000",
    display: "none",
    maxWidth: "100vw",
    maxHeight: "100vh",
  } satisfies Partial<CSSStyleDeclaration>)

  let position: "left" | "right" = "right"

  const applySize = (open: boolean) => {
    const small = window.innerWidth < 640
    if (open) {
      frame.style.width = small ? "100vw" : "420px"
      frame.style.height = small ? "100dvh" : "min(740px, 100dvh)"
    } else {
      frame.style.width = closed.width
      frame.style.height = closed.height
    }
  }

  window.addEventListener("message", (e: MessageEvent<HostMessage>) => {
    if (e.origin !== base || e.source !== frame.contentWindow || e.data?.source !== "marshaldesk")
      return
    if (e.data.type === "ready") {
      position = e.data.position === "left" ? "left" : "right"
      frame.style.left = position === "left" ? "0" : "auto"
      frame.style.right = position === "right" ? "0" : "auto"
      frame.style.display = "block"
    } else if (e.data.type === "blocked") {
      // Not an allowed domain for this workspace: show nothing.
      frame.remove()
    } else if (e.data.type === "resize") {
      applySize(Boolean(e.data.open))
    }
  })

  // Tell the widget about client-side navigation, so the inbox shows the current page.
  const notifyPage = () =>
    frame.contentWindow?.postMessage(
      { source: "marshaldesk-host", type: "page", page: window.location.href },
      base,
    )
  for (const method of ["pushState", "replaceState"] as const) {
    const original = history[method]
    history[method] = function (this: History, ...args: Parameters<History["pushState"]>) {
      const result = original.apply(this, args)
      setTimeout(notifyPage, 0)
      return result
    }
  }
  window.addEventListener("popstate", notifyPage)

  window.__marshaldesk = {
    open: () =>
      frame.contentWindow?.postMessage({ source: "marshaldesk-host", type: "open" }, base),
  }

  const mount = () => document.body.appendChild(frame)
  if (document.body) mount()
  else document.addEventListener("DOMContentLoaded", mount)
})()

export {}
