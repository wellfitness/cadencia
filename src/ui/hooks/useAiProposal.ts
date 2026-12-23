import { useCallback, useMemo, useState } from 'react';
import {
  computeMatchSignature,
  type CrossZoneMode,
  type MatchPreferences,
  type MatchedSegment,
  type PriorityTracks,
} from '@core/matching';
import {
  buildSessionSections,
  countFittingSongs,
  resolveProposal,
  sectionsKey,
  type MusicProposal,
  type ProposedSong,
  type ResolvedProposal,
} from '@core/proposal';
import type { ClassifiedSegment } from '@core/segmentation';
import type { Track } from '@core/tracks';
import { effectivePreferences, proposalForSections, type StoredProposal } from '@ui/state/aiProposal';

export interface ProposalOutcome {
  status: 'applied' | 'needs_confirmation';
  proposedCount: number;
  /** Posiciones en `proposal.songs`, desde 0, que no están en el catálogo activo. */
  notFound: readonly number[];
  /** Canciones encontradas cuya cadencia encaja en algún tramo. */
  fittingCount: number;
}

/** Lo que la tarjeta muestra de la propuesta aplicada. */
export interface ActiveProposalView {
  proposal: MusicProposal;
  foundCount: number;
  fittingCount: number;
  /** Canciones propuestas que suenan en la lista actual. */
  playingCount: number;
  missingSongs: readonly ProposedSong[];
  missingArtists: readonly string[];
}

export interface UseAiProposalArgs {
  /** Propuesta recuperada de sessionStorage. Solo se lee al montar. */
  initial: StoredProposal | null;
  segments: readonly ClassifiedSegment[] | null;
  pool: readonly Track[];
  basePreferences: MatchPreferences;
  crossZoneMode: CrossZoneMode;
  matched: readonly MatchedSegment[] | null;
  /** true si la lista actual tiene canciones cambiadas a mano. */
  hasManualChanges: boolean;
}

export interface UseAiProposalResult {
  stored: StoredProposal | null;
  /** Preferencias con las que se crea la lista. */
  preferences: MatchPreferences;
  priorityTracks: PriorityTracks;
  view: ActiveProposalView | null;
  isConfirming: boolean;
  apply: (proposal: MusicProposal) => ProposalOutcome;
  remove: () => void;
  confirmPending: () => void;
  cancelPending: () => void;
  clear: () => void;
  clearIfSectionsChange: (nextSegments: readonly ClassifiedSegment[]) => void;
}

const NO_PRIORITY: PriorityTracks = new Map();

/** Cambio a la espera de confirmación. `next: null` significa quitar la propuesta. */
interface PendingChange {
  next: StoredProposal | null;
}

/**
 * Propuesta de un asistente de IA para la sesión en curso. Es temporal: no
 * modifica las preferencias guardadas. Si aplicarla o quitarla regenera una
 * lista con cambios manuales, espera a que la persona lo confirme.
 */
export function useAiProposal({
  initial,
  segments,
  pool,
  basePreferences,
  crossZoneMode,
  matched,
  hasManualChanges,
}: UseAiProposalArgs): UseAiProposalResult {
  const [stored, setStored] = useState<StoredProposal | null>(initial);
  const [pending, setPending] = useState<PendingChange | null>(null);

  const sections = useMemo(() => buildSessionSections(segments ?? []), [segments]);
  const currentKey = useMemo(() => sectionsKey(sections), [sections]);

  const resolve = useCallback(
    (candidate: StoredProposal): ResolvedProposal =>
      resolveProposal(proposalForSections(candidate, currentKey), pool, sections),
    [currentKey, pool, sections],
  );

  const resolved = useMemo(() => (stored === null ? null : resolve(stored)), [stored, resolve]);
  const preferences = useMemo(
    () => effectivePreferences(basePreferences, stored),
    [basePreferences, stored],
  );
  const priorityTracks = resolved?.priorityTracks ?? NO_PRIORITY;

  const view = useMemo<ActiveProposalView | null>(() => {
    if (stored === null || resolved === null) return null;
    const { songs } = stored.proposal;
    const playingUris = new Set((matched ?? []).map((m) => m.track?.uri));
    const foundUris = new Set(resolved.songUris.filter((uri) => uri !== null));
    return {
      proposal: stored.proposal,
      foundCount: resolved.songUris.filter((uri) => uri !== null).length,
      fittingCount: countFittingSongs(resolved, pool, segments ?? []),
      playingCount: [...foundUris].filter((uri) => playingUris.has(uri)).length,
      missingSongs: songs.filter((_, i) => resolved.songUris[i] === null),
      missingArtists: resolved.missingArtists,
    };
  }, [stored, resolved, matched, pool, segments]);

  /** Aplica el cambio o lo deja pendiente. Una llamada posterior sustituye a la anterior. */
  const request = (
    next: StoredProposal | null,
    nextResolved: ResolvedProposal | null,
  ): ProposalOutcome['status'] => {
    const sign = (prefs: MatchPreferences, priority: PriorityTracks): string =>
      computeMatchSignature(segments, pool, prefs, crossZoneMode, priority);
    const losesManualChanges =
      hasManualChanges &&
      sign(preferences, priorityTracks) !==
        sign(
          effectivePreferences(basePreferences, next),
          nextResolved?.priorityTracks ?? NO_PRIORITY,
        );
    if (losesManualChanges) {
      setPending({ next });
      return 'needs_confirmation';
    }
    setPending(null);
    setStored(next);
    return 'applied';
  };

  const apply = (proposal: MusicProposal): ProposalOutcome => {
    const next: StoredProposal = { proposal, sectionsKey: currentKey };
    const nextResolved = resolve(next);
    return {
      status: request(next, nextResolved),
      proposedCount: proposal.songs.length,
      notFound: nextResolved.songUris.flatMap((uri, i) => (uri === null ? [i] : [])),
      fittingCount: countFittingSongs(nextResolved, pool, segments ?? []),
    };
  };

  const remove = (): void => {
    request(null, null);
  };

  const confirmPending = (): void => {
    if (pending !== null) setStored(pending.next);
    setPending(null);
  };

  const cancelPending = useCallback((): void => setPending(null), []);

  const clear = (): void => {
    setStored(null);
    setPending(null);
  };

  const clearIfSectionsChange = (nextSegments: readonly ClassifiedSegment[]): void => {
    if (sectionsKey(buildSessionSections(nextSegments)) !== currentKey) clear();
  };

  return {
    stored,
    preferences,
    priorityTracks,
    view,
    isConfirming: pending !== null,
    apply,
    remove,
    confirmPending,
    cancelPending,
    clear,
    clearIfSectionsChange,
  };
}
