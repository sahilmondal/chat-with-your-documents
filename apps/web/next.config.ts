import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  transpilePackages: ["@repo/ui-clients"],
  async rewrites() {
    if (process.env.NEXT_PUBLIC_API_URL) return []
    const target = (process.env.API_INTERNAL_URL ?? "http://localhost:3001").replace(/\/$/, "")
    return [
      {
        source: "/api/:path*",
        destination: `${target}/api/:path*`,
      },
    ]
  },
}

export default nextConfig
