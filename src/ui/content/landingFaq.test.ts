import { readFileSync } from 'node:fs';
import { HELP_ARTICLES } from '@ui/components/help/helpArticles';
import { FAQ_ITEMS, serializeJsonLd } from './landingFaq';

describe('contenido para agentes', () => {
  it('escapa los textos que podrían cerrar el script', () => {
    const data = { text: '</script><b>&' };
    const json = serializeJsonLd(data);
    expect(json).not.toMatch(/[<>&]/);
    expect(JSON.parse(json)).toEqual(data);
  });

  it('index.md lleva las mismas preguntas y respuestas que la portada', () => {
    const markdown = readFileSync('public/index.md', 'utf8');
    for (const { q, a } of FAQ_ITEMS) {
      expect(markdown).toContain(`### ${q}`);
      for (const paragraph of [a].flat()) expect(markdown).toContain(paragraph);
    }
  });

  it('llms.txt enlaza todos los artículos de ayuda', () => {
    const llms = readFileSync('public/llms.txt', 'utf8');
    for (const { path, title, description } of HELP_ARTICLES) {
      expect(llms).toContain(`[${title}](https://cadencia.movimientofuncional.app${path}): ${description}`);
    }
  });
});
