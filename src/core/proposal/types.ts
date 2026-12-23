import type { MacroGenreId } from '../tracks/genreCategories';

/**
 * Límites de una propuesta. Protegen la búsqueda en el catálogo frente a
 * entradas desmesuradas: el texto llega de un asistente externo y no es fiable.
 */
export const PROPOSAL_LIMITS = { songs: 100, artists: 30, textLength: 200 } as const;

export interface ProposedSong {
  title: string;
  artist: string;
  /** Tramo del resumen de la sesión para el que se reserva. Empieza en 1. */
  section?: number;
}

/**
 * Propuesta musical de un asistente de IA. Solo lleva gustos: los BPM y las
 * URIs salen siempre del catálogo, nunca de aquí.
 */
export interface MusicProposal {
  genres: MacroGenreId[];
  /** Ausente = se respeta la preferencia guardada. */
  allEnergetic?: boolean;
  songs: ProposedSong[];
  artists: string[];
}

export type ProposalError =
  | 'not_found'
  | 'empty'
  | 'too_many_songs'
  | 'too_many_artists'
  | 'text_too_long';

export type ParseProposalResult =
  | {
      ok: true;
      proposal: MusicProposal;
      /** Elementos descartados: géneros desconocidos y entradas incompletas. */
      ignoredCount: number;
    }
  | { ok: false; error: ProposalError };
