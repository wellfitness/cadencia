import { HELP_ARTICLES } from './components/help/helpArticles';

/**
 * Rutas que pinta la app (además de la portada). El servidor solo entrega
 * index.html en estas y responde 404 en el resto, así que una ruta nueva hay
 * que añadirla aquí y en public/.htaccess. appRoutes.test.ts lo comprueba.
 */
export const APP_ROUTES: readonly string[] = [
  '/callback',
  '/tv',
  '/catalogo',
  '/preferencias',
  '/cuenta',
  '/calendario',
  '/ayuda',
  ...HELP_ARTICLES.map((article) => article.path),
];

/**
 * Rutas en las que el service worker puede responder con index.html. Workbox
 * compara con la ruta más los parámetros, por eso se admite `?…` al final.
 */
export const APP_ROUTES_PATTERN = new RegExp(
  `^(?:/|(?:${APP_ROUTES.join('|')})/?)(?:\\?.*)?$`,
);
