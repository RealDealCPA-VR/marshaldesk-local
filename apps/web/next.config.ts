import type { NextConfig } from "next"
import path from "node:path"

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: ["@marshaldesk/shared", "@marshaldesk/db"],
  serverExternalPackages: ["pg", "@prisma/adapter-pg", "nodemailer"],
  poweredByHeader: false,
  images: { unoptimized: true },
}

export default config
