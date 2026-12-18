import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  webpack: (config) => {
    // The vendored SDK imports its own files as './client.js' (ESM style, as in Ember's packages/ember-sdk).
    // Webpack resolves those to the .ts sources; Turbopack can't yet, so dev and build run with --webpack.
    config.resolve.extensionAlias = { ...config.resolve.extensionAlias, '.js': ['.ts', '.js'] }
    return config
  },
}

export default nextConfig
