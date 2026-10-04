"use client"

import { MenuIcon } from "lucide-react"
import Link from "next/link"
import { Button, buttonVariants } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { SessionButton } from "./session-button"

export function MobileNav() {
  return (
    <Sheet>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" className="sm:hidden" aria-label="Open menu" />}
      >
        <MenuIcon />
      </SheetTrigger>
      <SheetContent side="right" className="surface-marketing w-72">
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
        </SheetHeader>
        <nav className="flex flex-col gap-1 px-4">
          <a href="#how" className={cn(buttonVariants({ variant: "ghost" }), "justify-start")}>
            How it works
          </a>
          <SessionButton className="justify-start" />
          <Link href="/auth/sign-up" className={cn(buttonVariants(), "mt-2")}>
            Get started
          </Link>
        </nav>
      </SheetContent>
    </Sheet>
  )
}
