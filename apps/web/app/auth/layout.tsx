import Link from "next/link"
import { Logo } from "@/components/brand"

// One layout for /auth/sign-in and /auth/sign-up: the logo and the backdrop never remount
// when the form changes. The backdrop panel shows on large screens only.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="surface-marketing grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col px-4 py-5 sm:px-8">
        <Link href="/" aria-label="MarshalDesk home" className="w-fit">
          <Logo />
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
      <div className="relative hidden overflow-hidden border-l border-border lg:block">
        <div aria-hidden className="backdrop-field absolute inset-0" />
        <div className="absolute inset-x-0 bottom-0 p-10">
          <p className="max-w-md font-display text-3xl leading-tight text-balance">
            Answers from your documents. You, when they run out.
          </p>
        </div>
      </div>
    </main>
  )
}
