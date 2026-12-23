import {
  getAlternativeBpmRange,
  getPrimaryCadenceMax,
  getZoneCriteria,
} from '../matching/zoneCriteria';
import type { HeartRateZone } from '../physiology/karvonen';
import type { CadenceProfile } from '../segmentation/sessionPlan';
import type { ClassifiedSegment } from '../segmentation/types';
import { MACRO_GENRES } from '../tracks/genreCategories';
import type { Sport } from '../user/userInputs';

/** Máximo de tramos: mantiene el resumen en unos 1.500 caracteres. */
export const MAX_SECTIONS = 24;

/** Pendiente media a partir de la cual un tramo se describe como subida o bajada. */
const TERRAIN_SLOPE = 0.02;

export type SectionTerrain = 'up' | 'down' | 'flat';

export interface SessionSection {
  /** Número de tramo, empezando en 1. Es el que usa la propuesta. */
  index: number;
  startSec: number;
  durationSec: number;
  zone: HeartRateZone;
  cadenceProfile: CadenceProfile;
  /** null en sesiones sin recorrido. */
  terrain: SectionTerrain | null;
}

export interface TempoRange {
  zone: HeartRateZone;
  cadenceProfile: CadenceProfile;
  ranges: [number, number][];
}

/**
 * Lo único que Cadencia cuenta de la sesión a un asistente externo. No añadir
 * aquí datos fisiológicos, potencia, nombre de la ruta, coordenadas ni
 * canciones del catálogo (la política de Spotify prohíbe pasarlas a una IA).
 */
export interface SessionBrief {
  sport: Sport;
  totalMinutes: number;
  songsNeeded: number;
  sections: SessionSection[];
  tempoRanges: TempoRange[];
}

interface ZoneShare {
  zone: HeartRateZone;
  cadenceProfile: CadenceProfile;
  seconds: number;
}

interface Group {
  startSec: number;
  durationSec: number;
  startDistance: number;
  endDistance: number;
  startElevation: number;
  endElevation: number;
  shares: ZoneShare[];
}

/** Zona y perfil que más tiempo ocupan. En empate, los que aparecen antes. */
function dominant(group: Group): ZoneShare {
  return group.shares.reduce((best, share) => (share.seconds > best.seconds ? share : best));
}

function isSameKind(a: Group, b: Group): boolean {
  const da = dominant(a);
  const db = dominant(b);
  return da.zone === db.zone && da.cadenceProfile === db.cadenceProfile;
}

function join(a: Group, b: Group): Group {
  const shares = a.shares.map((share) => ({ ...share }));
  for (const share of b.shares) {
    const same = shares.find(
      (s) => s.zone === share.zone && s.cadenceProfile === share.cadenceProfile,
    );
    if (same) same.seconds += share.seconds;
    else shares.push({ ...share });
  }
  return {
    ...a,
    durationSec: a.durationSec + b.durationSec,
    endDistance: b.endDistance,
    endElevation: b.endElevation,
    shares,
  };
}

function joinEqualNeighbours(groups: readonly Group[]): Group[] {
  const out: Group[] = [];
  for (const group of groups) {
    const previous = out[out.length - 1];
    if (previous !== undefined && isSameKind(previous, group)) {
      out[out.length - 1] = join(previous, group);
    } else {
      out.push(group);
    }
  }
  return out;
}

/** Une el tramo más corto con el vecino de intensidad más parecida. */
function joinShortest(groups: readonly Group[]): Group[] {
  let shortest = 0;
  groups.forEach((group, i) => {
    if (group.durationSec < groups[shortest]!.durationSec) shortest = i;
  });
  const zone = dominant(groups[shortest]!).zone;
  const zoneGap = (i: number): number => {
    const neighbour = groups[i];
    return neighbour === undefined
      ? Number.POSITIVE_INFINITY
      : Math.abs(dominant(neighbour).zone - zone);
  };
  const first = zoneGap(shortest - 1) <= zoneGap(shortest + 1) ? shortest - 1 : shortest;
  return [
    ...groups.slice(0, first),
    join(groups[first]!, groups[first + 1]!),
    ...groups.slice(first + 2),
  ];
}

function terrainOf(group: Group): SectionTerrain | null {
  const distance = group.endDistance - group.startDistance;
  if (distance <= 0) return null;
  const slope = (group.endElevation - group.startElevation) / distance;
  if (slope >= TERRAIN_SLOPE) return 'up';
  if (slope <= -TERRAIN_SLOPE) return 'down';
  return 'flat';
}

/** Tramos de la sesión en orden, listos para describirlos. Determinista. */
export function buildSessionSections(segments: readonly ClassifiedSegment[]): SessionSection[] {
  let groups = joinEqualNeighbours(
    segments.map((segment) => ({
      startSec: segment.startSec,
      durationSec: segment.durationSec,
      startDistance: segment.startDistanceMeters,
      endDistance: segment.endDistanceMeters,
      startElevation: segment.startElevationMeters,
      endElevation: segment.endElevationMeters,
      shares: [
        {
          zone: segment.zone,
          // Perfil que aplica de verdad el motor (en carrera siempre 'flat').
          cadenceProfile: getZoneCriteria(segment.zone, segment.cadenceProfile, segment.sport)
            .cadenceProfile,
          seconds: segment.durationSec,
        },
      ],
    })),
  );
  while (groups.length > MAX_SECTIONS) groups = joinEqualNeighbours(joinShortest(groups));

  return groups.map((group, i) => {
    const { zone, cadenceProfile } = dominant(group);
    return {
      index: i + 1,
      startSec: group.startSec,
      durationSec: group.durationSec,
      zone,
      cadenceProfile,
      terrain: terrainOf(group),
    };
  });
}

/** Identifica la estructura de tramos, para saber si una reserva sigue valiendo. */
export function sectionsKey(sections: readonly SessionSection[]): string {
  return sections
    .map((s) => `${Math.round(s.startSec)}:${Math.round(s.durationSec)}:${s.zone}:${s.cadenceProfile}`)
    .join('>');
}

export function buildSessionBrief(
  segments: readonly ClassifiedSegment[],
  songsNeeded: number,
): SessionBrief {
  const sport = segments[0]?.sport ?? 'bike';
  const sections = buildSessionSections(segments);
  const tempoRanges: TempoRange[] = [];
  for (const { zone, cadenceProfile } of sections) {
    if (tempoRanges.some((r) => r.zone === zone && r.cadenceProfile === cadenceProfile)) continue;
    const criteria = getZoneCriteria(zone, cadenceProfile, sport);
    const alternative = getAlternativeBpmRange(criteria);
    tempoRanges.push({
      zone,
      cadenceProfile,
      ranges: [
        [Math.round(criteria.cadenceMin), Math.round(getPrimaryCadenceMax(criteria))],
        [Math.round(alternative.min), Math.round(alternative.max)],
      ],
    });
  }
  tempoRanges.sort((a, b) => a.zone - b.zone || a.cadenceProfile.localeCompare(b.cadenceProfile));
  const totalSec = segments.reduce((total, segment) => total + segment.durationSec, 0);
  return { sport, totalMinutes: Math.round(totalSec / 60), songsNeeded, sections, tempoRanges };
}

const PROFILE_LABEL: Record<CadenceProfile, string> = {
  flat: 'pedaleo ágil',
  climb: 'escalada',
  sprint: 'sprint',
};

const TERRAIN_LABEL: Record<SectionTerrain, string> = {
  up: 'sube',
  down: 'baja',
  flat: 'llano',
};

function describeEffort(
  sport: Sport,
  { zone, cadenceProfile }: Pick<SessionSection, 'zone' | 'cadenceProfile'>,
): string {
  return sport === 'run' ? `Z${zone}` : `Z${zone} ${PROFILE_LABEL[cadenceProfile]}`;
}

function describeDuration(durationSec: number): string {
  return durationSec < 60 ? `${Math.round(durationSec)} s` : `${Math.round(durationSec / 60)} min`;
}

/** Resumen legible, común a la petición que se copia y a la herramienta. */
export function formatSessionBrief(brief: SessionBrief): string {
  const sport = brief.sport === 'run' ? 'Carrera' : 'Ciclismo';
  return [
    `Sesión: ${sport}, ${brief.totalMinutes} min, ${brief.songsNeeded} canciones.`,
    'Tramos en orden (Z1 suave, Z6 máximo):',
    ...brief.sections.map((section) => {
      const terrain = section.terrain === null ? '' : `, ${TERRAIN_LABEL[section.terrain]}`;
      const effort = describeEffort(brief.sport, section);
      return `${section.index}. ${describeDuration(section.durationSec)}, ${effort}${terrain}`;
    }),
    'BPM que encajan:',
    ...brief.tempoRanges.map((range) => {
      const values = range.ranges.map(([min, max]) => `${min}-${max}`).join(' o ');
      return `${describeEffort(brief.sport, range)}: ${values}`;
    }),
    `Géneros: ${MACRO_GENRES.map((genre) => genre.id).join(', ')}`,
  ].join('\n');
}
