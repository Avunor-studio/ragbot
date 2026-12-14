import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

const baseCspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
];

const strictCsp = [...baseCspDirectives, "frame-ancestors 'none'"].join("; ");
const embedCsp = [...baseCspDirectives, "frame-ancestors https: http://localhost:*"].join("; ");

const commonHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // Allow browser-native Web Speech API microphone exclusively on same-origin pages
    value: "camera=(), microphone=(self), geolocation=(), interest-cohort=()",
  },
  ...(isProd
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [
      {
        // Strict anti-clickjacking headers on all routes except /embed
        source: "/((?!embed).*)",
        headers: [
          ...commonHeaders,
          { key: "Content-Security-Policy", value: strictCsp },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        // Controlled iframe embedding exclusively for the public Campus AI widget (/embed)
        source: "/embed",
        headers: [
          ...commonHeaders,
          { key: "Content-Security-Policy", value: embedCsp },
        ],
      },
    ];
  },
};

export default nextConfig;
