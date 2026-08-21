import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the guarded Customizer E2E server independent from a developer's
  // already-running local dev server and its `.next` lock.
  distDir: process.env.CUSTOMIZER_E2E_SERVER === "1" ? ".next-customizer-e2e" : ".next",
};

export default nextConfig;
