import type { MatchPreferences } from '@core/matching';
import { parseMusicProposal, type MusicProposal } from '@core/proposal';

/** Propuesta activa. Vive solo en la sesión: nunca llega a cadenciaStore ni a Drive. */
export interface StoredProposal {
  proposal: MusicProposal;
  /** Tramos de la sesión para la que se pidió (ver `sectionsKey` en core). */
  sectionsKey: string;
}

/** Valida lo leído de sessionStorage. Devuelve null si no es utilizable. */
export function parseStoredProposal(value: unknown): StoredProposal | null {
  if (typeof value !== 'object' || value === null) return null;
  const { proposal, sectionsKey } = value as Record<string, unknown>;
  if (typeof sectionsKey !== 'string') return null;
  const parsed = parseMusicProposal(proposal);
  return parsed.ok ? { proposal: parsed.proposal, sectionsKey } : null;
}

/** true si la propuesta manda sobre los géneros o la energía guardados. */
export function overridesPreferences(proposal: MusicProposal): boolean {
  return proposal.genres.length > 0 || proposal.allEnergetic !== undefined;
}

/**
 * Preferencias con las que se crea la lista: las guardadas, sustituidas solo en
 * lo que la propuesta decide. No modifica `base`.
 */
export function effectivePreferences(
  base: MatchPreferences,
  stored: StoredProposal | null,
): MatchPreferences {
  if (stored === null || !overridesPreferences(stored.proposal)) return base;
  const { genres, allEnergetic } = stored.proposal;
  return {
    ...base,
    ...(genres.length > 0 ? { preferredGenres: genres } : {}),
    ...(allEnergetic !== undefined ? { allEnergetic } : {}),
  };
}

/**
 * Propuesta aplicable a los tramos actuales. Si la sesión ha cambiado, los
 * números de tramo ya no significan lo mismo y se quitan las reservas.
 */
export function proposalForSections(stored: StoredProposal, currentKey: string): MusicProposal {
  if (stored.sectionsKey === currentKey) return stored.proposal;
  return {
    ...stored.proposal,
    songs: stored.proposal.songs.map(({ title, artist }) => ({ title, artist })),
  };
}
