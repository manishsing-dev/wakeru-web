import type { NextConfig } from "next";
import { configureQa } from "./src/env/qa";

configureQa();

const nextConfig: NextConfig = {
  ...(process.env.WAKERU_TEST_DIST_DIR === ".next/appearance-test" ? { distDir: ".next/appearance-test" } : {}),
  ...(process.env.WAKERU_TEST_DIST_DIR === ".next/wak-qa" ? { distDir: ".next/wak-qa" } : {}),
  async headers() {
    return [{
      // Font binaries are immutable only under an explicit versioned path.
      source: '/fonts/wakeru-v1/:file*.woff2',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    }];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;
