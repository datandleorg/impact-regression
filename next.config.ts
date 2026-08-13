import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  /** Avoid dev-only overlay / segment tooling edge cases in some setups. */
  devIndicators: false,
  /** Enable standalone output for Docker builds. */
  output: 'standalone',
}

export default nextConfig
