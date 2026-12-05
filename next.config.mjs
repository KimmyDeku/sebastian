/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The live-browser driver runs on the server only and must not be bundled.
  experimental: { serverComponentsExternalPackages: ["playwright-core"] },
  eslint: { ignoreDuringBuilds: true },
  // Browsers keep Sebastian's own images, logos, icons and video for a week (and refresh them quietly after).
  async headers() {
    const cache = [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }];
    // Security headers for every page and API response.
    const security = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=(self), usb=(), interest-cohort=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ];
    return [
      { source: "/:path*", headers: security },
      ...["/images/:path*", "/logos/:path*", "/icons/:path*", "/videos/:path*", "/audio/:path*"].map((source) => ({ source, headers: cache })),
      // The admin area: never indexed, never cached.
      { source: "/admin", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "no-store" }] },
      { source: "/api/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "no-store" }] },
    ];
  },
};
export default nextConfig;
