import { describe, expect, it } from 'vitest';
import type { ClassifiedSegment } from '../segmentation/types';
import type { Track } from '../tracks/types';
import { buildSessionSections } from './brief';
import { countFittingSongs, resolveProposal } from './resolve';
import type { MusicProposal, ProposedSong } from './types';

function track(uri: string, name: string, artist: string, overrides: Partial<Track> = {}): Track {
  return {
    uri,
    name,
    album: '',
    artists: artist.split(';'),
    genres: [],
    tempoBpm: 87,
    energy: 0.7,
    valence: 0.7,
    danceability: 0.7,
    durationMs: 200_000,
    source: 'nativo',
    ...overrides,
  };
}

function segment(startSec: number, zone: ClassifiedSegment['zone']): ClassifiedSegment {
  return {
    sport: 'bike',
    startSec,
    durationSec: 60,
    avgPowerWatts: 200,
    zone,
    cadenceProfile: 'flat',
    startDistanceMeters: 0,
    endDistanceMeters: 0,
    startElevationMeters: 0,
    endElevationMeters: 0,
    startLat: 0,
    startLon: 0,
  };
}

const segments = [segment(0, 2), segment(60, 3)];
const sections = buildSessionSections(segments);

const withSongs = (...songs: ProposedSong[]): MusicProposal => ({ genres: [], songs, artists: [] });

function findOne(title: string, artist: string, pool: readonly Track[]): string | null {
  return resolveProposal(withSongs({ title, artist }), pool, sections).songUris[0] ?? null;
}

describe('resolveProposal: canciones', () => {
  it.each([
    ['devuelveme a mi chica', 'hombres g', 'Devuélveme a mi chica', 'Hombres G'],
    ['Don’t Stop Me Now', 'Queen', "Don't Stop Me Now", 'Queen'],
    ['Born in the USA', 'Bruce Springsteen', 'Born in the U.S.A.', 'Bruce Springsteen'],
    ['Back in Black', 'ACDC', 'Back In Black', 'AC/DC'],
    ['Uptown Funk', 'Mark Ronson ft. Bruno Mars', 'Uptown Funk (feat. Bruno Mars)', 'Mark Ronson'],
    ['Under Pressure', 'Queen & David Bowie', 'Under Pressure', 'Queen;David Bowie'],
    ['September', 'Earth, Wind & Fire', 'September', 'Earth, Wind & Fire'],
  ])('encuentra «%s» de %s', (title, artist, name, catalogArtist) => {
    expect(findOne(title, artist, [track('a', name, catalogArtist)])).toBe('a');
  });

  it('no confunde canciones con el mismo título', () => {
    expect(findOne('Imagine', 'Madonna', [track('a', 'Imagine', 'John Lennon')])).toBeNull();
  });

  it('un título sin letras ni números no coincide con otro', () => {
    expect(findOne('???', 'X', [track('a', '!!!', 'X')])).toBeNull();
  });

  it('un artista sin letras ni números no coincide con otro', () => {
    expect(findOne('Hit', '???', [track('a', 'Hit', '!!!')])).toBeNull();
  });

  it('elige una sola versión y prefiere la propia', () => {
    const original = track('a', 'Jump', 'Van Halen');
    const remaster = track('b', 'Jump - 2015 Remaster', 'Van Halen');
    const song = withSongs({ title: 'Jump', artist: 'Van Halen' });
    expect([...resolveProposal(song, [original, remaster], sections).priorityTracks.keys()]).toEqual([
      'a',
    ]);
    const own = { ...remaster, source: 'user' };
    expect([...resolveProposal(song, [original, own], sections).priorityTracks.keys()]).toEqual([
      'b',
    ]);
  });

  it('mantiene la posición de las que faltan', () => {
    const result = resolveProposal(
      withSongs({ title: 'No está', artist: 'X' }, { title: 'Jump', artist: 'Van Halen' }),
      [track('a', 'Jump', 'Van Halen')],
      sections,
    );
    expect(result.songUris).toEqual([null, 'a']);
  });
});

describe('resolveProposal: tramos', () => {
  const pool = [track('a', 'Jump', 'Van Halen')];
  const jump = { title: 'Jump', artist: 'Van Halen' };
  const windowFor = (...songs: ProposedSong[]): unknown =>
    resolveProposal(withSongs(...songs), pool, sections).priorityTracks.get('a');

  it('traduce el número de tramo a su intervalo', () => {
    expect(windowFor({ ...jump, section: 2 })).toEqual({ fromSec: 60, toSec: 120 });
  });

  it('sin tramo o con uno inexistente puede sonar en cualquiera', () => {
    expect(windowFor(jump)).toBeNull();
    expect(windowFor({ ...jump, section: 99 })).toBeNull();
  });

  it('repetida, conserva la primera reserva que exista', () => {
    expect(windowFor(jump, { ...jump, section: 1 }, { ...jump, section: 2 })).toEqual({
      fromSec: 0,
      toSec: 60,
    });
  });
});

describe('resolveProposal: artistas', () => {
  it('añade una versión de cada canción sin pisar las elegidas', () => {
    const pool = [
      track('a', 'Jump', 'Van Halen'),
      track('b', 'Jump (Live)', 'Van Halen'),
      track('c', 'Panama', 'Van Halen'),
      track('d', 'Dreams', 'Van Halen'),
      track('e', 'Otra', 'Queen'),
    ];
    const result = resolveProposal(
      {
        genres: [],
        songs: [{ title: 'Jump', artist: 'Van Halen', section: 2 }],
        artists: ['van halen'],
      },
      pool,
      sections,
    );
    expect([...result.priorityTracks]).toEqual([
      ['a', { fromSec: 60, toSec: 120 }],
      ['c', 'secondary'],
      ['d', 'secondary'],
    ]);
    expect(result.songUris).toEqual(['a']);
  });
});

describe('resolveProposal: versiones con colaboradores', () => {
  const pool = [
    track('a', 'The Show Must Go On - Remastered 2011', 'Queen'),
    track('b', 'The Show Must Go On - Live at The O2, London, UK / 04/07/2018', 'Queen;Adam Lambert'),
  ];

  it('un artista no aporta el mismo tema dos veces', () => {
    const result = resolveProposal({ genres: [], songs: [], artists: ['Queen'] }, pool, sections);
    expect([...result.priorityTracks.keys()]).toEqual(['a']);
  });

  it('ni repite uno ya elegido como canción o por otro artista', () => {
    const result = resolveProposal(
      {
        genres: [],
        songs: [{ title: 'The Show Must Go On', artist: 'Queen' }],
        artists: ['Adam Lambert', 'Queen'],
      },
      pool,
      sections,
    );
    expect([...result.priorityTracks.keys()]).toEqual(['a']);
  });
});

describe('resolveProposal: artistas que faltan', () => {
  it('los distingue de los que sí tienen canciones', () => {
    const result = resolveProposal(
      { genres: [], songs: [], artists: ['Queen', 'Nadie'] },
      [track('a', 'Otra', 'Queen')],
      sections,
    );
    expect(result.missingArtists).toEqual(['Nadie']);
  });
});

describe('countFittingSongs', () => {
  it('cuenta las que encajan en cadencia en algún tramo, sin repetir', () => {
    const pool = [track('a', 'Jump', 'X'), track('b', 'Rápida', 'X', { tempoBpm: 250 })];
    const resolved = resolveProposal(
      withSongs(
        { title: 'Jump', artist: 'X' },
        { title: 'Jump', artist: 'X' },
        { title: 'Rápida', artist: 'X' },
      ),
      pool,
      sections,
    );
    expect(countFittingSongs(resolved, pool, segments)).toBe(1);
  });
});
