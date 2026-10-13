/** @type {import('next').NextConfig} */
const nextConfig = {
  // Genera servidor standalone per a Docker (inclou totes les deps necessàries)
  output: "standalone",

  // No aturar el build per errors d'ESLint (es revisen localment amb npm run lint)
  eslint: { ignoreDuringBuilds: true },
  // No aturar el build per errors de TypeScript no crítics
  typescript: { ignoreBuildErrors: true },

  // pdf-parse and its dependencies use ESM that breaks webpack; mark all as external
  // (Next.js 14 uses experimental.serverComponentsExternalPackages)
  experimental: {
    serverComponentsExternalPackages: ["pdf-parse", "pdf-to-img", "pdfjs-dist", "@napi-rs/canvas", "node-cron", "sharp", "jszip", "mammoth", "xlsx", "docx", "tesseract.js", "@react-pdf/renderer"],
    instrumentationHook: true,
    // pdfkit (informe PDF dels plens) carrega les fonts estàndard en temps d'execució: el traçat no les detecta
    outputFileTracingIncludes: {
      "/api/municipi/[slug]/plens/[id]/informe": ["./node_modules/pdfkit/js/**/*"],
    },
    serverActions: {
      // Aumenta el límit del cos de la petició per permetre pujades grans (fins a 3 GB)
      bodySizeLimit: "3gb",
    },
  },

  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        "fs/promises": false,
        path: false,
        crypto: false,
        os: false,
        stream: false,
        buffer: false,
      };
    }
    return config;
  },

  headers: async () => {
    // Next.js dev mode (React Refresh) necessita 'unsafe-eval'; en producció no cal
    const isDev = process.env.NODE_ENV !== 'production';
    const scriptSrc = isDev
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:"
      : "script-src 'self' 'unsafe-inline' blob:";
    // El SDK de Sentry/GlitchTip al navegador envia events directament al DSN —
    // cal afegir-ne l'origen a connect-src o la CSP els bloquejaria.
    // hls.js descarrega les llistes i els segments HLS del Canal Parlament per XHR
    let connectSrc = "'self' blob: https://media.watchity.com https://*.watchity.com";
    if (process.env.NEXT_PUBLIC_GLITCHTIP_DSN) {
      try {
        connectSrc += ` ${new URL(process.env.NEXT_PUBLIC_GLITCHTIP_DSN).origin}`;
      } catch {}
    }
    const csp = `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; connect-src ${connectSrc}; worker-src 'self' blob:; media-src 'self' blob: https:; frame-src 'self' https://www.youtube-nocookie.com;`;

    return [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-XSS-Protection', value: '1; mode=block' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        { key: 'Content-Security-Policy', value: csp },
      ],
    },
    // Geometria de l'Atles (public/maps/atles-*.vN.json): nom versionat → immutable
    {
      source: '/maps/:fitxer(atles-.*\\.v\\d+\\.json)',
      headers: [
        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
      ],
    },
    // El preview de fitxers (PDF, imatges) s'ha de poder mostrar en iframe
    {
      source: '/api/drive/preview/(.*)',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'self'" },
      ],
    },
    // El preview de versions anteriors d'un fitxer (mateix visor en iframe)
    {
      source: '/api/drive/versions/:versionId/preview',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'self'" },
      ],
    },
    // Fitxers dins d'una carpeta compartida (share page, visor en iframe)
    {
      source: '/api/share/:id/node/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'self'" },
      ],
    },
    // El preview de fitxers compartits (share page)
    {
      source: '/api/share/(.*)/preview',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'self'" },
      ],
    },
  ];
  },
};

export default nextConfig;
