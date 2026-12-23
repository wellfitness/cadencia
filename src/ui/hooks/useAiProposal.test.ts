import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EMPTY_PREFERENCES } from '@core/matching';
import type { MusicProposal } from '@core/proposal';
import type { ClassifiedSegment } from '@core/segmentation';
import type { Track } from '@core/tracks';
import { useAiProposal, type ProposalOutcome, type UseAiProposalArgs } from './useAiProposal';

function track(uri: string, name: string, tempoBpm = 87): Track {
  return {
    uri,
    name,
    album: '',
    artists: ['X'],
    genres: [],
    tempoBpm,
    energy: 0.7,
    valence: 0.7,
    danceability: 0.7,
    durationMs: 200_000,
    source: 'nativo',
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

const songs = (...titles: string[]): MusicProposal => ({
  genres: [],
  songs: titles.map((title) => ({ title, artist: 'X' })),
  artists: [],
});

const baseArgs: UseAiProposalArgs = {
  initial: null,
  segments: [segment(0, 2), segment(60, 3)],
  pool: [track('a', 'Uno'), track('b', 'Dos'), track('c', 'Rápida', 250)],
  basePreferences: { ...EMPTY_PREFERENCES, seed: 7 },
  crossZoneMode: 'overlap',
  matched: null,
  hasManualChanges: false,
};

function setup(overrides: Partial<UseAiProposalArgs> = {}) {
  const initialProps = { ...baseArgs, ...overrides };
  const hook = renderHook((props: UseAiProposalArgs) => useAiProposal(props), { initialProps });
  const apply = (proposal: MusicProposal): ProposalOutcome => {
    let outcome: ProposalOutcome | undefined;
    act(() => {
      outcome = hook.result.current.apply(proposal);
    });
    return outcome!;
  };
  return { ...hook, apply, initialProps };
}

describe('useAiProposal', () => {
  it('sin cambios manuales aplica y cuenta el resultado', () => {
    const { result, apply } = setup();
    expect(apply(songs('Uno', 'No está', 'Rápida'))).toEqual({
      status: 'applied',
      proposedCount: 3,
      notFound: [1],
      fittingCount: 1,
    });
    expect([...result.current.priorityTracks.keys()]).toEqual(['a', 'c']);
    expect(result.current.view).toMatchObject({ foundCount: 2, fittingCount: 1 });
    expect(result.current.view?.missingSongs).toEqual([{ title: 'No está', artist: 'X' }]);
  });

  it('con cambios manuales espera la confirmación', () => {
    const { result, apply } = setup({ hasManualChanges: true });
    expect(apply(songs('Uno')).status).toBe('needs_confirmation');
    expect(result.current.isConfirming).toBe(true);
    expect(result.current.stored).toBeNull();

    act(() => result.current.cancelPending());
    expect(result.current.isConfirming).toBe(false);
    expect(result.current.stored).toBeNull();

    apply(songs('Uno'));
    act(() => result.current.confirmPending());
    expect(result.current.isConfirming).toBe(false);
    expect(result.current.stored?.proposal).toEqual(songs('Uno'));
  });

  it('no pide confirmar si la lista no va a cambiar', () => {
    const { apply } = setup({ hasManualChanges: true });
    expect(apply(songs('No está')).status).toBe('applied');
  });

  it('quitar la propuesta también protege los cambios manuales', () => {
    const { result, apply, rerender, initialProps } = setup();
    apply(songs('Uno'));
    rerender({ ...initialProps, hasManualChanges: true });
    act(() => result.current.remove());
    expect(result.current.isConfirming).toBe(true);
    expect(result.current.stored).not.toBeNull();
    act(() => result.current.confirmPending());
    expect(result.current.stored).toBeNull();
    expect(result.current.preferences).toBe(initialProps.basePreferences);
  });

  it.each([false, true])(
    'de dos llamadas seguidas queda la última (cambios manuales: %s)',
    (hasManualChanges) => {
      const { result } = setup({ hasManualChanges });
      act(() => {
        result.current.apply(songs('Uno'));
        result.current.apply(songs('Dos'));
      });
      if (hasManualChanges) act(() => result.current.confirmPending());
      expect(result.current.stored?.proposal).toEqual(songs('Dos'));
    },
  );

  it('una canción que faltaba aparece al ampliar el catálogo', () => {
    const { result, apply, rerender, initialProps } = setup();
    apply(songs('Nueva'));
    expect(result.current.view?.foundCount).toBe(0);
    rerender({ ...initialProps, pool: [...initialProps.pool, track('n', 'Nueva')] });
    expect(result.current.view?.foundCount).toBe(1);
  });

  it('cuenta las que suenan en la lista actual', () => {
    const matched = [
      { ...segment(0, 2), track: track('a', 'Uno'), matchScore: 1, matchQuality: 'strict' as const },
    ];
    const { result, apply } = setup({ matched });
    apply(songs('Uno', 'Dos'));
    expect(result.current.view?.playingCount).toBe(1);
  });

  it('al procesar otra ruta solo se conserva si los tramos son los mismos', () => {
    const { result, apply } = setup();
    apply(songs('Uno'));
    act(() => result.current.clearIfSectionsChange([segment(0, 2), segment(60, 3)]));
    expect(result.current.stored).not.toBeNull();
    act(() => result.current.clearIfSectionsChange([segment(0, 5)]));
    expect(result.current.stored).toBeNull();
  });

  it('si cambian los tramos se conserva la canción sin su reserva', () => {
    const { result, apply, rerender, initialProps } = setup();
    apply({ genres: [], songs: [{ title: 'Uno', artist: 'X', section: 2 }], artists: [] });
    expect(result.current.priorityTracks.get('a')).toEqual({ fromSec: 60, toSec: 120 });
    rerender({ ...initialProps, segments: [segment(0, 4), segment(60, 5)] });
    expect(result.current.priorityTracks.get('a')).toBeNull();
  });
});
