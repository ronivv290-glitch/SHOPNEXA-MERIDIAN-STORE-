import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

function syncRootDropInUpdates(): void {
  try {
    const rootDir = __dirname;
    const rootEntries = fs.readdirSync(rootDir);
    const rules: Array<{ pattern: RegExp; targetRel: string }> = [
      { pattern: /^AdminProductEditor(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/AdminProductEditor.tsx' },
      { pattern: /^ProductDetailView(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/ProductDetailView.tsx' },
      { pattern: /^CustomerAccountView(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/CustomerAccountView.tsx' },
      { pattern: /^AdminDashboard(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/AdminDashboard.tsx' },
      { pattern: /^ProductUploadView(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/ProductUploadView.tsx' },
      { pattern: /^AppDownloadSection(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/AppDownloadSection.tsx' },
      { pattern: /^PWAInstallButton(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/PWAInstallButton.tsx' },
      { pattern: /^HomeScreenInstallModal(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/HomeScreenInstallModal.tsx' },
      { pattern: /^StoreContext(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/context/StoreContext.tsx' },
      { pattern: /^imageOptimizer(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/utils/imageOptimizer.ts' },
      { pattern: /^Header(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/Header.tsx' },
      { pattern: /^ShopnexaLogo(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/components/ShopnexaLogo.tsx' },
      { pattern: /^main(?:\s*\((\d+)\))?\.tsx(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'src/main.tsx' },
      { pattern: /^mailer(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'server/mailer.ts' },
      { pattern: /^telegram(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'server/telegram.ts' },
      { pattern: /^productAi(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'server/productAi.ts' },
      { pattern: /^aiEditorRoute(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'server/aiEditorRoute.ts' },
      { pattern: /^customerSupportAi(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'server/customerSupportAi.ts' },
      { pattern: /^translate(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'server/translate.ts' },
      { pattern: /^payments(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'server/payments.ts' },
      { pattern: /^productManagerRoutes(?:\s*\((\d+)\))?\.ts(?:\s*\((\d+)\))?(?:\.txt)?$/i, targetRel: 'server/productManagerRoutes.ts' },
      { pattern: /^pwa-512x512(?:\s*\((\d+)\))?\.png$/i, targetRel: 'public/pwa-512x512.png' },
      { pattern: /^pwa-maskable-512x512(?:\s*\((\d+)\))?\.png$/i, targetRel: 'public/pwa-maskable-512x512.png' },
      { pattern: /^pwa-192x192(?:\s*\((\d+)\))?\.png$/i, targetRel: 'public/pwa-192x192.png' },
      { pattern: /^apple-touch-icon(?:\s*\((\d+)\))?\.png$/i, targetRel: 'public/apple-touch-icon.png' },
      { pattern: /^favicon-96x96(?:\s*\((\d+)\))?\.png$/i, targetRel: 'public/favicon-96x96.png' },
      { pattern: /^favicon-48x48(?:\s*\((\d+)\))?\.png$/i, targetRel: 'public/favicon-48x48.png' },
      { pattern: /^favicon(?:\s*\((\d+)\))?\.ico$/i, targetRel: 'public/favicon.ico' },
    ];

    for (const rule of rules) {
      const matches: Array<{ file: string; num: number; mtimeMs: number }> = [];
      for (const name of rootEntries) {
        const m = name.match(rule.pattern);
        if (!m) continue;
        const full = path.resolve(rootDir, name);
        try {
          const st = fs.statSync(full);
          if (!st.isFile() || st.size <= 0) continue;
          matches.push({ file: full, num: m[1] ? Number(m[1]) : (m[2] ? Number(m[2]) : 0), mtimeMs: st.mtimeMs });
        } catch {
          // ignore unreadable entry
        }
      }
      if (matches.length === 0) continue;
      // Prefer highest browser-duplicate number (e.g. "AdminProductEditor (1).tsx"), then newest mtime
      matches.sort((a, b) => (b.num !== a.num ? b.num - a.num : b.mtimeMs - a.mtimeMs));
      const chosen = matches[0];
      const targetPath = path.resolve(rootDir, rule.targetRel);
      const srcBuf = fs.readFileSync(chosen.file);
      const sameContent = fs.existsSync(targetPath) && Buffer.compare(srcBuf, fs.readFileSync(targetPath)) === 0;
      if (!sameContent) {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, srcBuf);
        console.log(`[auto-place] Applied ${path.basename(chosen.file)} -> ${rule.targetRel}`);
      }
    }
  } catch (err) {
    console.warn('[auto-place] skipped:', err instanceof Error ? err.message : err);
  }
}

export default defineConfig(() => {
  syncRootDropInUpdates();
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'sync-pwa-short-title',
        transformIndexHtml(html: string): string {
          return html.replace(
            /(<meta\s+name="apple-mobile-web-app-title"\s+content=")[^"]*(")/i,
            '$1SHOPNEXA$2',
          );
        },
      },
      VitePWA({
        registerType: 'prompt',
        includeAssets: [],
        manifest: {
          id: '/',
          name: 'SHOPNEXA MERIDIAN STORE – THE FUTURE OF SHOPPING',
          short_name: 'SHOPNEXA',
          description: 'SHOP • DISCOVER • ENJOY — Direct luxury shopping & global marketplace.',
          theme_color: '#182948',
          background_color: '#182948',
          display: 'standalone',
          orientation: 'portrait-primary',
          prefer_related_applications: false,
          categories: ['shopping', 'business'],
          start_url: '/',
          scope: '/',
          shortcuts: [
            {
              name: 'Admin Dashboard',
              short_name: 'Admin',
              description: 'Open SHOPNEXA Admin Console',
              url: '/?page=admin',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Shop All Products',
              short_name: 'Shop',
              description: 'Browse full SHOPNEXA catalog',
              url: '/?page=shop',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Track Order',
              short_name: 'Track',
              description: 'Track customer orders live',
              url: '/?page=track',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: false,
          skipWaiting: false,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/assets/aistudio/**',
            '**/Screenshot_*',
            '**/download/**',
            '**/shopnexa-one-upload*',
            '**/pwa-192x192.png',
            '**/pwa-512x512.png',
            '**/pwa-maskable-512x512.png',
          ],
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/uploads\//,
            /^\/\.well-known\//,
            /^\/manifest\.json$/,
            /^\/manifest\.webmanifest$/,
            /^\/robots\.txt$/,
            /^\/sitemap\.xml$/,
            /^\/health$/,
            /^\/google[a-z0-9]+\.html$/i,
          ],
          runtimeCaching: [
            {
              urlPattern: /\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/uploads\/.*\.(?:jpg|jpeg|png|webp|gif)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'uploads-images-cache',
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
