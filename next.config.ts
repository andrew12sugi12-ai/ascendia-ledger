import type { NextConfig } from "next";

// Defense-in-depth HTTP security headers applied to every response.
// A restrictive script-src is intentionally avoided so Next.js hydration keeps
// working without nonce plumbing; frame-ancestors/X-Frame-Options give the
// high-value clickjacking protection.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "object-src 'none'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // @react-pdf/renderer (server-side PDF generation) ships fontkit/yoga and must
  // run as a real Node module, not be bundled by webpack.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Proof uploads may be 5 MB (MAX_BYTES in lib/uploads). Next.js stops anything
  // over 1 MB by default, which is smaller than most phone photos.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
