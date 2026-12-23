import { isValidMacroId, type MacroGenreId } from '../tracks/genreCategories';
import {
  PROPOSAL_LIMITS,
  type MusicProposal,
  type ParseProposalResult,
  type ProposalError,
  type ProposedSong,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Texto recortado, o null si no es texto o queda vacío. */
function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function isTooLong(text: string): boolean {
  return text.length > PROPOSAL_LIMITS.textLength;
}

function fail(error: ProposalError): ParseProposalResult {
  return { ok: false, error };
}

/**
 * Valida una propuesta de origen no fiable (texto pegado o herramienta de un
 * agente). Nunca lanza. Los elementos sueltos incorrectos se descartan y se
 * cuentan; superar un límite invalida la propuesta entera, para no recortarla
 * en silencio.
 */
export function parseMusicProposal(input: unknown): ParseProposalResult {
  if (!isRecord(input)) return fail('not_found');

  const rawSongs = asArray(input['songs']);
  const rawArtists = asArray(input['artists']);
  if (rawSongs.length > PROPOSAL_LIMITS.songs) return fail('too_many_songs');
  if (rawArtists.length > PROPOSAL_LIMITS.artists) return fail('too_many_artists');

  let ignoredCount = 0;

  const genres = new Set<MacroGenreId>();
  for (const raw of asArray(input['genres'])) {
    const id = cleanText(raw)?.toLowerCase();
    if (id !== undefined && isValidMacroId(id)) genres.add(id);
    else ignoredCount++;
  }

  const songs: ProposedSong[] = [];
  for (const raw of rawSongs) {
    const title = isRecord(raw) ? cleanText(raw['title']) : null;
    const artist = isRecord(raw) ? cleanText(raw['artist']) : null;
    if (!isRecord(raw) || title === null || artist === null) {
      ignoredCount++;
      continue;
    }
    if (isTooLong(title) || isTooLong(artist)) return fail('text_too_long');
    const section = raw['section'];
    const hasSection = typeof section === 'number' && Number.isInteger(section) && section >= 1;
    songs.push(hasSection ? { title, artist, section } : { title, artist });
  }

  const artists = new Set<string>();
  for (const raw of rawArtists) {
    const artist = cleanText(raw);
    if (artist === null) {
      ignoredCount++;
      continue;
    }
    if (isTooLong(artist)) return fail('text_too_long');
    artists.add(artist);
  }

  const allEnergetic = input['allEnergetic'];
  const hasEnergy = typeof allEnergetic === 'boolean';
  if (genres.size === 0 && songs.length === 0 && artists.size === 0 && !hasEnergy) {
    return fail('empty');
  }

  const proposal: MusicProposal = {
    genres: [...genres],
    songs,
    artists: [...artists],
    ...(hasEnergy ? { allEnergetic } : {}),
  };
  return { ok: true, proposal, ignoredCount };
}

interface BraceBlock {
  start: number;
  end: number;
}

/**
 * Pares de llaves del texto, ordenados por cierre. Un solo recorrido con pila,
 * para que un texto lleno de llaves sin cerrar no dispare el coste. Las llaves
 * dentro de comillas no cuentan; un salto de línea cierra las comillas porque
 * JSON no los admite dentro de un texto.
 */
function findBraceBlocks(text: string): BraceBlock[] {
  const blocks: BraceBlock[] = [];
  const open: number[] = [];
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"' || ch === '\n') inString = false;
    } else if (ch === '{') {
      open.push(i);
    } else if (ch === '}') {
      const start = open.pop();
      if (start !== undefined) blocks.push({ start, end: i + 1 });
    } else if (ch === '"' && open.length > 0) {
      inString = true;
    }
  }
  return blocks;
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Busca una propuesta en la respuesta completa de un asistente, que suele
 * llevar texto alrededor o un bloque de código. Devuelve la última válida:
 * si hay un ejemplo previo, la definitiva es la del final.
 */
export function extractProposalFromText(text: string): ParseProposalResult {
  const blocks = findBraceBlocks(text);
  let lastError: ParseProposalResult | null = null;
  let skipFrom = Number.POSITIVE_INFINITY;
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i]!;
    // Interior de un objeto ya leído: sus canciones no son propuestas.
    if (block.start >= skipFrom) continue;
    const parsed = tryParseJson(text.slice(block.start, block.end));
    if (parsed === undefined) continue;
    skipFrom = block.start;
    const result = parseMusicProposal(parsed);
    if (result.ok) return result;
    lastError ??= result;
  }
  return lastError ?? fail('not_found');
}
