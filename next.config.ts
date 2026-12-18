import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.WAKERU_TEST_DIST_DIR === ".next/appearance-test" ? { distDir: ".next/appearance-test" } : {}),
  ...(process.env.WAKERU_TEST_DIST_DIR === ".next/wak-qa" ? { distDir: ".next/wak-qa" } : {}),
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
