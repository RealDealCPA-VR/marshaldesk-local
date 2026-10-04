import type { Metadata, Viewport } from "next"
import { GeistMono } from "geist/font/mono"
import { GeistPixelSquare } from "geist/font/pixel"
import { GeistSans } from "geist/font/sans"
import { THEME_SCRIPT } from "@/lib/theme-script"
import { cn } from "@/lib/utils"
import "./globals.css"

export const metadata: Metadata = {
  title: { default: "MarshalDesk", template: "%s · MarshalDesk" },
  description:
    "A support widget with an agent that answers from your documents and hands off when it cannot.",
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(GeistSans.variable, GeistMono.variable, GeistPixelSquare.variable)}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
