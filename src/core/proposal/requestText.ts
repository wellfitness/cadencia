import { formatSessionBrief, type SessionBrief } from './brief';
import { PROPOSAL_LIMITS } from './types';

/** Canciones que conviene pedir: el doble, porque algunas no estarán en el catálogo. */
export function suggestedSongCount(songsNeeded: number): number {
  return Math.min(PROPOSAL_LIMITS.songs, Math.max(1, songsNeeded) * 2);
}

/** Petición completa que la persona pega en su asistente de IA. */
export function buildRequestText(brief: SessionBrief, wish: string): string {
  const cleanWish = wish.trim();
  const intro = ['Ayúdame a elegir la música de mi sesión de cardio.'];
  if (cleanWish !== '') intro.push(`Lo que me apetece: ${cleanWish}`);
  return `${intro.join('\n')}

${formatSessionBrief(brief)}

Cómo hacerlo:
- Si tienes acceso a mi Spotify, ten en cuenta lo que suelo escuchar. Si no lo tienes, básate en lo que te cuento y no des por hecho mis gustos.
- Propón unas ${suggestedSongCount(brief.songsNeeded)} canciones. Son más de las necesarias porque algunas no estarán en mi catálogo.
- Si una canción va especialmente bien en un tramo, indica su número en "section". Si no, omite ese campo.
- Usa los rangos de BPM como orientación. No me des los BPM de las canciones.
- Responde solo con un bloque JSON con este formato:
{"genres":["rock"],"songs":[{"title":"Título","artist":"Artista","section":1}],"artists":["Artista"]}
- "genres" y "artists" son opcionales. En "genres" usa solo los géneros de la lista.
- Añade "allEnergetic": true solo si quiero que toda la sesión suene con energía.`;
}
