import { cn } from "@/lib/utils"

/** The repeated motif: three dots. Logo mark and active indicator. Never invent another. */
export function ThreeDots({ className, active }: { className?: string; active?: boolean }) {
  return (
    <span aria-hidden className={cn("inline-flex items-center gap-[3px]", className)}>
      <span
        className={cn("size-[5px] rounded-full bg-current", active ? "opacity-100" : "opacity-90")}
      />
      <span
        className={cn("size-[5px] rounded-full bg-current", active ? "opacity-70" : "opacity-60")}
      />
      <span
        className={cn("size-[5px] rounded-full bg-current", active ? "opacity-40" : "opacity-30")}
      />
    </span>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-medium tracking-tight", className)}>
      <span className="grid size-7 place-items-center rounded-md bg-foreground text-background">
        <ThreeDots />
      </span>
      MarshalDesk
    </span>
  )
}
