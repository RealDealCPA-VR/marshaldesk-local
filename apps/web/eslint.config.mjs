import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", "public/embed.js", "next-env.d.ts", "components/ui/**"] },
]

export default config
