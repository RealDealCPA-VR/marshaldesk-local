import { HomeView } from "@/components/dashboard/home/home-view"

export default function DashboardHomePage() {
  return (
    <HomeView
      publicUrl={(process.env.PUBLIC_URL ?? "http://localhost:8080").replace(/\/$/, "")}
      demoSiteUrl={process.env.DEMO_SITE_URL || null}
      development={(process.env.APP_ENV ?? "development") !== "production"}
    />
  )
}
