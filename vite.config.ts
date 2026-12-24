import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';
import { APP_ROUTES_PATTERN } from './src/ui/appRoutes';
import { FAQ_ITEMS, buildFaqJsonLd, serializeJsonLd } from './src/ui/content/landingFaq';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'cadencia:faq-json-ld',
      transformIndexHtml: () => [
        {
          tag: 'script',
          attrs: { type: 'application/ld+json' },
          children: serializeJsonLd(buildFaqJsonLd(FAQ_ITEMS)),
          injectTo: 'head',
        },
      ],
    },
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // El mapa del service worker incluiria rutas del ordenador que compila.
        sourcemap: false,
        // El bundle principal supera los 2 MiB por defecto desde la expansion
        // del catalogo a 10.000 tracks (CSV bundled). Subimos el limite a
        // 5 MiB para que el SW lo precachee igualmente — sin esto la PWA no
        // funcionaria offline tras la primera carga.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Solo las rutas de la app caen en index.html. Sin esto, quien la tiene
        // instalada veria la portada en llms.txt, sitemap.xml o cualquier
        // direccion inexistente, en vez de lo que responde el servidor.
        navigateFallbackAllowlist: [APP_ROUTES_PATTERN],
      },
      includeAssets: [
        'favicon-16x16.png',
        'favicon-32x32.png',
        'favicon-64x64.png',
        'apple-touch-icon.png',
        'og-image.png',
        'robots.txt',
      ],
      manifest: {
        // `id` explicito: sin el, el navegador deriva la identidad del PWA de
        // start_url. Si en el futuro cambiamos start_url, el navegador trataria
        // la PWA como una app distinta y la reinstalaria. Fijar `id` ahora
        // evita ese problema.
        id: '/',
        name: 'Cadencia — disfruta del cardio a tu ritmo',
        short_name: 'Cadencia',
        description:
          'Música de Spotify sincronizada con la intensidad de tu cardio, para corredores y ciclistas. Outdoor desde un GPX o indoor desde sesiones por bloques.',
        theme_color: '#00bec8',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'es',
        dir: 'ltr',
        orientation: 'portrait-primary',
        categories: ['fitness', 'sports', 'health', 'music'],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        // Screenshots para el «Richer PWA Install UI» de Chrome 99+. Se necesita
        // al menos uno con form_factor='wide' (desktop) y otro sin form_factor
        // (móvil) o el navegador avisa con warning en DevTools y cae al install
        // prompt minimal. Reutilizamos los heroes para no inflar el bundle con
        // capturas dedicadas — son las imágenes de la landing, perfectamente
        // representativas de cómo se ve la app.
        screenshots: [
          {
            src: 'hero_cadencia.webp',
            sizes: '2560x1429',
            type: 'image/webp',
            form_factor: 'wide',
            label: 'Cadencia en pantalla amplia',
          },
          {
            src: 'hero_cadencia_movil.webp',
            sizes: '804x1440',
            type: 'image/webp',
            label: 'Cadencia en móvil',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@core': path.resolve(__dirname, './src/core'),
      '@integrations': path.resolve(__dirname, './src/integrations'),
      '@ui': path.resolve(__dirname, './src/ui'),
      '@data': path.resolve(__dirname, './src/data'),
    },
  },
  build: {
    outDir: 'dist',
    // 'hidden' genera archivos .map para debugging propio pero NO incluye la
    // linea `//# sourceMappingURL=...` al final del .js. Resultado: el navegador
    // no los busca y quedan en dist/ para depurar en local. No se publican:
    // el deploy los salta y .htaccess responde 404 a cualquier .map.
    sourcemap: 'hidden',
    rollupOptions: {
      output: {
        // Separar Recharts del bundle principal: solo se carga cuando el
        // usuario llega al paso Ruta o al ResultStep (charts de elevacion y
        // de zona). React en su propio chunk para que se cachee a parte y
        // sobreviva a re-deploys de la app.
        // En forma de funcion y no de objeto: con el objeto, Rollup mete React
        // en el chunk de Recharts y deja 'react-vendor' vacio.
        manualChunks: (id) => {
          if (/[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/.test(id)) {
            return 'react-vendor';
          }
          if (/[\\/]node_modules[\\/]recharts[\\/]/.test(id)) return 'recharts';
          return undefined;
        },
      },
    },
  },
  server: {
    // Escuchar tambien en 127.0.0.1 (no solo localhost). Necesario para PKCE
    // de Spotify, que exige IP loopback explicita en HTTP de dev.
    host: '127.0.0.1',
  },
});
