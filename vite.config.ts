import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The database address, the Groq key and Lutéa's settings. Git ignores this file, and it is never put in a build.
try { process.loadEnvFile('.env.local'); } catch { /* no file */ }

/**
 * The production page can only load from, and connect to, its own origin.
 * So nothing can be sent to any other site. Accounts and Lutéa's AI go through our own server.
 */
const csp = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self'",
  "object-src 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ');

// IndexedDB belongs to one exact origin, port included. Dev and preview share a
// fixed port so saved records never seem to vanish because the port moved.
const server = { host: 'localhost', port: 5180, strictPort: true };

/** Accounts while developing. `npm start` uses server/index.ts instead. Lutéa's AI answers only with LUTEA_AI=test. */
const api = (): Plugin => ({
  name: 'hermoon-api', apply: 'serve',
  async configureServer(s) {
    if (process.env.VITEST) return;
    const { accounts } = await import('./server/account.ts'), { openMongo } = await import('./server/mongo.ts');
    if (process.env.MONGODB_URI && !/<[^>]*password>/i.test(process.env.MONGODB_URI)) {
      // Never the real database. A user that may only open `hermoon` is refused here, and then the pages simply run without accounts.
      try {
        const mongo = await openMongo(process.env.MONGODB_URI, 'hermoon-dev');
        const account = await accounts(mongo.db).catch(async (e) => { await mongo.close(); throw e; });
        s.httpServer?.on('close', () => void mongo.close());
        s.middlewares.use('/api/account', (q, a) => void account.handle(q, a, q.url ?? '/'));
      } catch { s.config.logger.warn('No practice database here, so accounts are off in this preview.'); }
    }
    { const { makeChat } = await import('./server/chat.ts'), { corePrompt } = await import('./server/prompt.ts'), chat = makeChat(corePrompt); s.middlewares.use('/api/chat', (q, a) => void chat(q, a)); }
  },
});

/** Makes the phone build installable and able to open with no signal. Only the app's own files are cached, never records. */
const phoneApp = (): Plugin => ({
  name: 'phone-app', apply: 'build',
  transformIndexHtml: () => [{ tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' }],
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const files = ['./', ...Object.keys(bundle).filter((f) => !/\.(woff|map|html)$/.test(f)), 'logo.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
      const html = bundle['index.html'], version = createHash('sha256').update(files.join() + (html?.type === 'asset' ? html.source : '')).digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify({
        name: 'Hermoon', short_name: 'Hermoon', start_url: './', scope: './', display: 'standalone', orientation: 'portrait', background_color: '#f6f2fa', theme_color: '#f6f2fa',
        icons: [192, 512].map((n) => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })),
      }) });
      // A new version waits until the app is closed, so an open page never loses its files.
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const NAME = 'hermoon-${version}', FILES = ${JSON.stringify(files)};
addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES))));
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^(lutea|hermoon|fleur)-/.test(k) && k !== NAME).map((k) => caches.delete(k))))));
addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreVary: true })).then((r) => r || fetch(e.request)));
});
` });
    },
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [
    react(), tailwindcss(), api(), ...(mode === 'phone' ? [phoneApp()] : []),
    {
      name: 'csp', apply: 'build',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }],
    },
  ],
  base: mode === 'phone' ? './' : '/',
  server, preview: server,
  build: { chunkSizeWarningLimit: 1000, outDir: mode === 'phone' ? 'dist-phone' : 'dist' },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
}));
