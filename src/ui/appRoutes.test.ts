import { readFileSync } from 'node:fs';
import { APP_ROUTES, APP_ROUTES_PATTERN } from './appRoutes';

const read = (file: string): string => readFileSync(file, 'utf8');

/** Reglas de public/.htaccess que entregan index.html. */
function serverRoutePatterns(): RegExp[] {
  const rules = read('public/.htaccess').matchAll(/^\s*RewriteRule (\S+) \/index\.html \[L\]$/gm);
  return [...rules].map((rule) => new RegExp(rule[1] ?? ''));
}

/** Apache compara la ruta sin la barra inicial. */
function serverServesApp(route: string): boolean {
  return serverRoutePatterns().some((pattern) => pattern.test(route.slice(1)));
}

/** Rutas que la app compara de forma explícita en su código. */
function routesInCode(): string[] {
  const code = ['src/main.tsx', 'src/ui/App.tsx', 'src/ui/pages/help/HelpRouter.tsx']
    .map(read)
    .join('\n');
  const matches = code.matchAll(/(?:pathname === |pathname\.startsWith\(|case )'(\/[^']+)'/g);
  return [...matches].map((match) => match[1] ?? '');
}

const UNKNOWN_ROUTES = [
  '/no-existe',
  '/ayuda/no-existe',
  '/ayudante',
  '/tv/otra',
  '/llms.txt',
  '/.well-known/mcp/server-card.json',
];

describe('rutas de la app', () => {
  it('declara todas las rutas que usa el código', () => {
    const found = routesInCode();
    expect(found).toContain('/callback');
    expect(found).toContain('/ayuda/zonas');
    expect(APP_ROUTES).toEqual(expect.arrayContaining(found));
  });

  it.each(APP_ROUTES)('el servidor y la app instalada entregan %s', (route) => {
    expect(serverServesApp(route)).toBe(true);
    expect(APP_ROUTES_PATTERN.test(route)).toBe(true);
  });

  it('la app instalada admite parámetros, como la vuelta de Spotify', () => {
    expect(APP_ROUTES_PATTERN.test('/callback?code=a.b&state=c')).toBe(true);
    expect(APP_ROUTES_PATTERN.test('/?ref=telegram')).toBe(true);
  });

  it.each(UNKNOWN_ROUTES)('no entrega la app en %s', (route) => {
    expect(serverServesApp(route)).toBe(false);
    expect(APP_ROUTES_PATTERN.test(route)).toBe(false);
  });
});
