import { describe, expect, it } from 'vitest';
import type { ClassifiedSegment } from '../segmentation/types';
import type { Track } from '../tracks/types';
import { matchTracksToSegments, type CrossZoneMode } from './match';
import { filterByPriority } from './priority';
import { computeMatchSignature } from './signature';
import { EMPTY_PREFERENCES, type PriorityTracks, type TrackPriority } from './types';

function track(uri: string, overrides: Partial<Track> = {}): Track {
  return {
    uri,
    name: uri,
    album: '',
    artists: ['X'],
    genres: [],
    tempoBpm: 87,
    energy: 0.75,
    valence: 0.7,
    danceability: 0.7,
    durationMs: 60_000,
    source: 'nativo',
    ...overrides,
  };
}

function segments(count: number): ClassifiedSegment[] {
  return Array.from({ length: count }, (_, i) => ({
    sport: 'bike' as const,
    startSec: i * 60,
    durationSec: 60,
    avgPowerWatts: 200,
    zone: 3 as const,
    cadenceProfile: 'flat' as const,
    startDistanceMeters: 0,
    endDistanceMeters: 0,
    startElevationMeters: 0,
    endElevationMeters: 0,
    startLat: 0,
    startLon: 0,
  }));
}

/** Encaja en cadencia pero puntúa peor que cualquier canción por defecto. */
const weak = (uri: string): Track => track(uri, { energy: 0, valence: 0, tempoBpm: 81 });

const priority = (...entries: [string, TrackPriority][]): PriorityTracks => new Map(entries);

const MODES: readonly CrossZoneMode[] = ['overlap', 'discrete'];
const uris = (list: readonly { track: Track | null }[]): (string | undefined)[] =>
  list.map((m) => m.track?.uri);

describe('filterByPriority', () => {
  const all = ['a', 'b', 'c', 'd'].map((uri) => ({ track: track(uri) }));
  const names = (p: PriorityTracks | undefined, at: number, from = all): string[] =>
    filterByPriority(from, p, at).map((c) => c.track.uri);
  const p = priority(['a', { fromSec: 60, toSec: 120 }], ['b', null]);

  it('primero las reservadas para este momento, con inicio incluido y final no', () => {
    expect(names(p, 60)).toEqual(['a']);
    expect(names(p, 119)).toEqual(['a']);
    expect(names(p, 120)).toEqual(['a', 'b']);
  });

  it('después las libres, sin adelantar las reservadas', () => {
    expect(names(p, 0)).toEqual(['b']);
  });

  it('después el resto y, solo si no queda nada más, las reservadas para luego', () => {
    const reserved = priority(['a', { fromSec: 60, toSec: 120 }]);
    expect(names(reserved, 0)).toEqual(['b', 'c', 'd']);
    expect(names(reserved, 0, all.slice(0, 1))).toEqual(['a']);
  });

  it('las secundarias van tras las propuestas y antes que el resto', () => {
    const mixed = priority(['a', { fromSec: 60, toSec: 120 }], ['b', null], ['c', 'secondary']);
    expect(names(mixed, 60)).toEqual(['a']);
    expect(names(mixed, 0)).toEqual(['b']);
    expect(names(mixed, 0, all.filter(({ track: t }) => t.uri !== 'b'))).toEqual(['c']);
  });

  it('sin prioridades devuelve la misma lista', () => {
    expect(filterByPriority(all, undefined, 0)).toBe(all);
    expect(filterByPriority(all, new Map(), 0)).toBe(all);
  });
});

describe('matchTracksToSegments con prioridad', () => {
  const normal = Array.from({ length: 20 }, (_, i) => track(`n${i}`));

  describe.each(MODES)('modo %s', (crossZoneMode) => {
    it.each([undefined, 7])('la propuesta gana a otra mejor puntuada (semilla %s)', (seed) => {
      const prefs = seed === undefined ? EMPTY_PREFERENCES : { ...EMPTY_PREFERENCES, seed };
      const result = matchTracksToSegments(segments(1), [...normal, weak('p')], prefs, {
        crossZoneMode,
        priorityTracks: priority(['p', null]),
      });
      expect(uris(result)).toEqual(['p']);
    });

    it('la cadencia sigue siendo excluyente', () => {
      const result = matchTracksToSegments(
        segments(1),
        [...normal, track('p', { tempoBpm: 250 })],
        EMPTY_PREFERENCES,
        { crossZoneMode, priorityTracks: priority(['p', null]) },
      );
      expect(uris(result)).not.toContain('p');
    });

    it('la reservada suena en su bloque', () => {
      const result = matchTracksToSegments(segments(3), [...normal, weak('p')], EMPTY_PREFERENCES, {
        crossZoneMode,
        priorityTracks: priority(['p', { fromSec: 60, toSec: 120 }]),
      });
      expect(uris(result).indexOf('p')).toBe(1);
    });

    it('gana aunque ya haya sonado en listas anteriores', () => {
      const result = matchTracksToSegments(segments(1), [...normal, weak('p')], EMPTY_PREFERENCES, {
        crossZoneMode,
        previousUsageCount: new Map([['p', 5]]),
        priorityTracks: priority(['p', null]),
      });
      expect(uris(result)).toEqual(['p']);
    });

    it('las secundarias mejor puntuadas no dejan fuera a las propuestas', () => {
      const result = matchTracksToSegments(
        segments(4),
        [...normal, weak('p1'), weak('p2')],
        { ...EMPTY_PREFERENCES, seed: 42 },
        {
          crossZoneMode,
          priorityTracks: priority(
            ...normal.slice(0, 10).map((t): [string, TrackPriority] => [t.uri, 'secondary']),
            ['p1', null],
            ['p2', null],
          ),
        },
      );
      expect(uris(result).slice(0, 2).sort()).toEqual(['p1', 'p2']);
    });

    it('no repite canciones y es reproducible', () => {
      const run = (): (string | undefined)[] =>
        uris(
          matchTracksToSegments(
            segments(10),
            [...normal, weak('p1'), weak('p2'), weak('p3')],
            { ...EMPTY_PREFERENCES, seed: 42 },
            {
              crossZoneMode,
              priorityTracks: priority(['p1', null], ['p2', null], ['p3', null]),
            },
          ),
        );
      const first = run();
      expect(new Set(first).size).toBe(10);
      expect(first).toEqual(expect.arrayContaining(['p1', 'p2', 'p3']));
      expect(run()).toEqual(first);
    });

    it('una lista de prioridades vacía no cambia nada', () => {
      const prefs = { ...EMPTY_PREFERENCES, seed: 42 };
      expect(
        matchTracksToSegments(segments(5), normal, prefs, {
          crossZoneMode,
          priorityTracks: new Map(),
        }),
      ).toEqual(matchTracksToSegments(segments(5), normal, prefs, { crossZoneMode }));
    });
  });

  it('en modo por bloques usa el momento real de cada canción del bloque', () => {
    const block = [{ ...segments(1)[0]!, durationSec: 180 }];
    const result = matchTracksToSegments(block, [...normal, weak('p')], EMPTY_PREFERENCES, {
      crossZoneMode: 'discrete',
      priorityTracks: priority(['p', { fromSec: 60, toSec: 120 }]),
    });
    expect(uris(result).indexOf('p')).toBe(1);
  });
});

describe('computeMatchSignature con prioridad', () => {
  const sign = (p?: PriorityTracks): string =>
    computeMatchSignature(segments(2), [track('a')], EMPTY_PREFERENCES, 'overlap', p);

  it('no cambia si no hay prioridades', () => {
    expect(sign(new Map())).toBe(sign());
  });

  it('cambia con las canciones y sus intervalos, no con su orden', () => {
    const w = { fromSec: 0, toSec: 60 };
    expect(sign(priority(['a', null]))).not.toBe(sign());
    expect(sign(priority(['a', null]))).not.toBe(sign(priority(['b', null])));
    expect(sign(priority(['a', null]))).not.toBe(sign(priority(['a', w])));
    expect(sign(priority(['a', null]))).not.toBe(sign(priority(['a', 'secondary'])));
    expect(sign(priority(['a', w], ['b', null]))).toBe(sign(priority(['b', null], ['a', w])));
  });
});
