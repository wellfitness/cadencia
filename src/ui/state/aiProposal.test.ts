import { describe, expect, it } from 'vitest';
import type { MusicProposal } from '@core/proposal';
import { effectivePreferences, parseStoredProposal, proposalForSections } from './aiProposal';

const proposal: MusicProposal = {
  genres: ['rock'],
  allEnergetic: true,
  songs: [{ title: 'Jump', artist: 'Van Halen', section: 2 }],
  artists: [],
};
const base = { preferredGenres: ['pop' as const], allEnergetic: false, seed: 7 };
const stored = (overrides: Partial<MusicProposal> = {}): ReturnType<typeof parseStoredProposal> => ({
  proposal: { ...proposal, ...overrides },
  sectionsKey: 'k',
});

describe('effectivePreferences', () => {
  it('manda la propuesta y conserva la semilla', () => {
    expect(effectivePreferences(base, stored())).toEqual({
      preferredGenres: ['rock'],
      allEnergetic: true,
      seed: 7,
    });
  });

  it('respeta lo guardado en lo que la propuesta no decide', () => {
    const songsOnly: MusicProposal = { genres: [], songs: proposal.songs, artists: [] };
    expect(effectivePreferences(base, { proposal: songsOnly, sectionsKey: 'k' })).toBe(base);
    expect(effectivePreferences(base, null)).toBe(base);
    expect(effectivePreferences(base, stored({ genres: [] }))).toEqual({
      ...base,
      allEnergetic: true,
    });
  });

  it('no modifica las preferencias guardadas', () => {
    const original = structuredClone(base);
    effectivePreferences(base, stored());
    expect(base).toEqual(original);
  });
});

describe('proposalForSections', () => {
  it('mantiene las reservas si los tramos son los mismos', () => {
    expect(proposalForSections({ proposal, sectionsKey: 'k' }, 'k')).toBe(proposal);
  });

  it('quita las reservas si los tramos han cambiado', () => {
    expect(proposalForSections({ proposal, sectionsKey: 'k' }, 'otra')).toEqual({
      ...proposal,
      songs: [{ title: 'Jump', artist: 'Van Halen' }],
    });
  });
});

describe('parseStoredProposal', () => {
  it('recupera lo guardado', () => {
    const value = stored();
    expect(parseStoredProposal(JSON.parse(JSON.stringify(value)))).toEqual(value);
  });

  it.each([null, 3, {}, { proposal, sectionsKey: 1 }, { proposal: {}, sectionsKey: 'k' }])(
    'descarta %j',
    (value) => {
      expect(parseStoredProposal(value)).toBeNull();
    },
  );
});
