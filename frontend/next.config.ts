import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // Jest (via next/jest) only transpiles node_modules listed here; @segment/analytics-node
  // and its nested jose dep ship untranspiled ESM which breaks CopilotKit's test imports otherwise.
  transpilePackages: ['@segment/analytics-node', 'jose'],
  async redirects() {
    return [
      {
        source: '/dashboard/:path*',
        destination: '/disconnect/:path*',
        permanent: false,
      },
      {
        source: '/dashboard',
        destination: '/disconnect',
        permanent: false,
      },
    ]
  },
}

export default nextConfig