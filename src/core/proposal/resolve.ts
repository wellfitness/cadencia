import { passesCadenceFilter } from '../matching/candidates';
import type { PriorityTracks, TrackPriority } from '../matching/types';
import { getZoneCriteria } from '../matching/zoneCriteria';
import type { ClassifiedSegment } from '../segmentation/types';
import { cleanTitleForDedup, normalizeArtistsForDedup } from '../tracks/duplicates';
import type { Track } from '../tracks/types';
import type { SessionSection } from './brief';
import type { MusicProposal } from './types';

export interface ResolvedProposal {
  /** Canciones del catálogo activo que deben ir primero. Las de artistas, como secundarias. */
  priorityTracks: PriorityTracks;
  /** Por posición en `proposal.songs`. null = no está en el catálogo activo. */
  songUris: readonly (string | null)[];
  /** Artistas propuestos sin ninguna canción en el catálogo activo. */
  missingArtists: readonly string[];
}

/** Sin espacios, para que «U.S.A.» y «USA» o «AC/DC» y «ACDC» coincidan. */
function compact(text: string): string {
  return text.replace(/\s+/g, '');
}

function titleKey(title: string): string {
  return compact(cleanTitleForDedup(title));
}

function artistKey(artist: string): string {
  return compact(normalizeArtistsForDedup([artist]));
}

const ARTIST_SEPARATOR = /\s*[,;&]\s*|\s+(?:feat|ft|featuring|con|with|x)\b\.?\s+/i;

/**
 * Claves con las que puede figurar el artista propuesto: completo (para
 * «Earth, Wind & Fire») y cada parte (para «Mark Ronson ft. Bruno Mars»).
 */
function artistKeys(artist: string): Set<string> {
  const keys = [artist, ...artist.split(ARTIST_SEPARATOR)].map(artistKey);
  return new Set(keys.filter((key) => key !== ''));
}

/** Entre versiones de un mismo tema gana la propia y, si no, la primera del catálogo. */
function preferredVersion(versions: readonly Track[]): Track | undefined {
  return versions.find((track) => track.source === 'user') ?? versions[0];
}

interface PoolIndex {
  byTitle: ReadonlyMap<string, readonly Track[]>;
  byArtist: ReadonlyMap<string, readonly Track[]>;
}

function addTo(index: Map<string, Track[]>, key: string, track: Track): void {
  if (key === '') return;
  const tracks = index.get(key);
  if (tracks) tracks.push(track);
  else index.set(key, [track]);
}

/**
 * Normalizar miles de títulos es lo caro, así que el índice se calcula una vez
 * por catálogo. La clave es la propia lista: al cambiar el catálogo activo
 * llega otra y la anterior se libera sola.
 */
const indexCache = new WeakMap<readonly Track[], PoolIndex>();

function getPoolIndex(pool: readonly Track[]): PoolIndex {
  const cached = indexCache.get(pool);
  if (cached) return cached;
  const byTitle = new Map<string, Track[]>();
  const byArtist = new Map<string, Track[]>();
  for (const track of pool) {
    addTo(byTitle, titleKey(track.name), track);
    for (const key of new Set(track.artists.map(artistKey))) addTo(byArtist, key, track);
  }
  const index = { byTitle, byArtist };
  indexCache.set(pool, index);
  return index;
}

/** Canciones de cualquiera de esas claves de artista, en el orden de aparición. */
function tracksByArtist(index: PoolIndex, keys: ReadonlySet<string>): Set<Track> {
  const tracks = new Set<Track>();
  for (const key of keys) for (const track of index.byArtist.get(key) ?? []) tracks.add(track);
  return tracks;
}

/**
 * Traduce los títulos y artistas propuestos a canciones del catálogo activo.
 * Pura y determinista. De cada tema elige una sola versión, para que no suene
 * dos veces con URIs distintas.
 */
export function resolveProposal(
  proposal: MusicProposal,
  pool: readonly Track[],
  sections: readonly SessionSection[],
): ResolvedProposal {
  const priorityTracks = new Map<string, TrackPriority>();
  // Todas las versiones de los temas ya elegidos, para no añadir otra.
  const coveredUris = new Set<string>();
  const index = getPoolIndex(pool);

  const songUris = proposal.songs.map(({ title, artist, section }) => {
    const byArtist = tracksByArtist(index, artistKeys(artist));
    const versions = (index.byTitle.get(titleKey(title)) ?? []).filter((t) => byArtist.has(t));
    const track = preferredVersion(versions);
    if (track === undefined) return null;
    const target = section === undefined ? undefined : sections[section - 1];
    const window = target
      ? { fromSec: target.startSec, toSec: target.startSec + target.durationSec }
      : null;
    priorityTracks.set(track.uri, priorityTracks.get(track.uri) ?? window);
    for (const version of versions) coveredUris.add(version.uri);
    return track.uri;
  });

  const missingArtists: string[] = [];
  for (const artist of proposal.artists) {
    const byArtist = tracksByArtist(index, artistKeys(artist));
    if (byArtist.size === 0) missingArtists.push(artist);
    // Se agrupa por título y no por `dedupKey`, que incluye a los colaboradores
    // y separaría un directo con un artista invitado.
    const versionsByTitle = new Map<string, Track[]>();
    for (const track of byArtist) addTo(versionsByTitle, titleKey(track.name), track);
    for (const versions of versionsByTitle.values()) {
      const track = preferredVersion(versions);
      if (track === undefined || versions.some(({ uri }) => coveredUris.has(uri))) continue;
      priorityTracks.set(track.uri, 'secondary');
      for (const version of versions) coveredUris.add(version.uri);
    }
  }

  return { priorityTracks, songUris, missingArtists };
}

/** Canciones propuestas cuya cadencia encaja en al menos un bloque de la sesión. */
export function countFittingSongs(
  resolved: ResolvedProposal,
  pool: readonly Track[],
  segments: readonly ClassifiedSegment[],
): number {
  const uris = new Set(resolved.songUris.filter((uri) => uri !== null));
  if (uris.size === 0) return 0;
  const criteria = segments.map((s) => getZoneCriteria(s.zone, s.cadenceProfile, s.sport));
  return pool.filter(
    (track) =>
      uris.has(track.uri) && criteria.some((c) => passesCadenceFilter(track.tempoBpm, c)),
  ).length;
}
