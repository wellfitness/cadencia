import { describe, expect, it } from 'vitest';
import { getZoneCriteria } from '../matching';
import { getAlternativeBpmRange } from '../matching/zoneCriteria';
import type { HeartRateZone } from '../physiology/karvonen';
import type { ClassifiedSegment } from '../segmentation/types';
import {
  MAX_SECTIONS,
  buildSessionBrief,
  buildSessionSections,
  formatSessionBrief,
  sectionsKey,
} from './brief';
import { extractProposalFromText } from './parse';
import { buildRequestText } from './requestText';

/** Encadena bloques calculando el inicio de cada uno. */
function chain(parts: readonly Partial<ClassifiedSegment>[]): ClassifiedSegment[] {
  let startSec = 0;
  return parts.map((part) => {
    const segment: ClassifiedSegment = {
      sport: 'bike',
      startSec,
      durationSec: 60,
      avgPowerWatts: 200,
      zone: 2,
      cadenceProfile: 'flat',
      startDistanceMeters: 0,
      endDistanceMeters: 0,
      startElevationMeters: 0,
      endElevationMeters: 0,
      startLat: 0,
      startLon: 0,
      ...part,
    };
    startSec += segment.durationSec;
    return segment;
  });
}

const zones = (list: readonly HeartRateZone[]): ClassifiedSegment[] =>
  chain(list.map((zone) => ({ zone, cadenceProfile: 'flat' as const })));

const ALL_ZONES: readonly HeartRateZone[] = [1, 2, 3, 4, 5, 6];

describe('buildSessionSections', () => {
  it('une bloques seguidos iguales y conserva el orden', () => {
    const sections = buildSessionSections(zones([2, 2, 3, 2]));
    expect(sections.map((s) => [s.index, s.startSec, s.durationSec, s.zone])).toEqual([
      [1, 0, 120, 2],
      [2, 120, 60, 3],
      [3, 180, 60, 2],
    ]);
  });

  it('en carrera ignora el perfil de cadencia', () => {
    const segments = chain([
      { sport: 'run', zone: 3, cadenceProfile: 'flat' },
      { sport: 'run', zone: 3, cadenceProfile: 'climb' },
    ]);
    expect(buildSessionSections(segments)).toHaveLength(1);
  });

  it('limita los tramos sin perder tiempo ni dejar huecos', () => {
    const segments = zones(Array.from({ length: 60 }, (_, i) => ALL_ZONES[i % 6]!));
    const sections = buildSessionSections(segments);
    expect(sections.length).toBeLessThanOrEqual(MAX_SECTIONS);
    expect(sections.length).toBeGreaterThan(1);
    let cursor = 0;
    sections.forEach((section, i) => {
      expect(section.index).toBe(i + 1);
      expect(section.startSec).toBe(cursor);
      cursor += section.durationSec;
    });
    expect(cursor).toBe(3600);
    expect(buildSessionSections(segments)).toEqual(sections);
  });

  it('al unir, el tramo corto adopta la zona que más tiempo ocupa', () => {
    const parts = Array.from({ length: 25 }, (_, i): Partial<ClassifiedSegment> => ({
      zone: i % 2 === 0 ? 2 : 3,
      durationSec: i === 10 ? 20 : 120,
    }));
    const sections = buildSessionSections(chain(parts));
    expect(sections).toHaveLength(23);
    expect(sections[9]).toMatchObject({ zone: 3, durationSec: 260 });
  });

  it.each([
    [30, 'up'],
    [-30, 'down'],
    [5, 'flat'],
  ] as const)('1.000 m con %i m de desnivel es %s', (climb, terrain) => {
    const segments = chain([
      { endDistanceMeters: 1000, startElevationMeters: 100, endElevationMeters: 100 + climb },
    ]);
    expect(buildSessionSections(segments)[0]?.terrain).toBe(terrain);
  });

  it('sin distancia no hay dato de terreno', () => {
    expect(buildSessionSections(zones([2]))[0]?.terrain).toBeNull();
  });

  it('sin bloques no hay tramos', () => {
    expect(buildSessionSections([])).toEqual([]);
  });
});

describe('sectionsKey', () => {
  it('cambia con la estructura y no con el contenido repetido', () => {
    const key = (list: readonly HeartRateZone[]): string =>
      sectionsKey(buildSessionSections(zones(list)));
    expect(key([2, 3])).toBe(key([2, 3]));
    expect(key([2, 3])).not.toBe(key([3, 2]));
    expect(key([2, 3])).not.toBe(key([2, 3, 3]));
  });
});

describe('buildSessionBrief y formatSessionBrief', () => {
  it('toma los rangos de BPM de los criterios del motor', () => {
    const criteria = getZoneCriteria(3, 'flat', 'bike');
    const alt = getAlternativeBpmRange(criteria);
    expect(buildSessionBrief(zones([3]), 1).tempoRanges).toEqual([
      {
        zone: 3,
        cadenceProfile: 'flat',
        ranges: [
          [criteria.cadenceMin, criteria.cadenceMax],
          [alt.min, alt.max],
        ],
      },
    ]);
  });

  it('cabe en el tamaño recomendado en el peor caso', () => {
    const profiles = ['flat', 'climb', 'sprint'] as const;
    const segments = chain(
      Array.from({ length: 300 }, (_, i) => ({
        zone: ALL_ZONES[i % 6]!,
        cadenceProfile: profiles[Math.floor(i / 6) % 3]!,
        durationSec: 600,
        startDistanceMeters: i * 1000,
        endDistanceMeters: (i + 1) * 1000,
        endElevationMeters: 100,
      })),
    );
    const brief = buildSessionBrief(segments, 999);
    expect(brief.sections.length).toBeGreaterThan(1);
    expect(formatSessionBrief(brief).length).toBeLessThanOrEqual(1500);
  });

  it('enumera los tramos y los géneros admitidos', () => {
    const text = formatSessionBrief(buildSessionBrief(zones([2, 3]), 2));
    expect(text).toContain('1. 1 min, Z2');
    expect(text).toContain('2. 1 min, Z3');
    expect(text).toContain('soul_funk');
  });
});

describe('buildRequestText', () => {
  const brief = buildSessionBrief(zones([2, 3]), 8);

  it('incluye el deseo solo si existe', () => {
    expect(buildRequestText(brief, ' Rock de los 80 ')).toContain(
      'Lo que me apetece: Rock de los 80\n',
    );
    expect(buildRequestText(brief, '  ')).not.toContain('Lo que me apetece');
  });

  it('pide el doble de canciones sin pasar de 100', () => {
    expect(buildRequestText(brief, '')).toContain('unas 16 canciones');
    expect(buildRequestText({ ...brief, songsNeeded: 80 }, '')).toContain('unas 100 canciones');
  });

  it('su ejemplo de respuesta es una propuesta válida', () => {
    expect(extractProposalFromText(buildRequestText(brief, '')).ok).toBe(true);
  });

  it('no filtra potencia ni coordenadas', () => {
    const segments = chain([
      { zone: 3, avgPowerWatts: 98765, startLat: 42.123456, startLon: -8.654321 },
    ]);
    const text = buildRequestText(buildSessionBrief(segments, 1), '');
    for (const secret of ['98765', '42.12', '8.65']) expect(text).not.toContain(secret);
  });
});
