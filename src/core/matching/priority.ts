import type { Track } from '../tracks/types';
import type { PriorityTracks } from './types';

type Rank = 0 | 1 | 2 | 3 | 4;

function rankOf(uri: string, priority: PriorityTracks, slotStartSec: number): Rank {
  const window = priority.get(uri);
  if (window === undefined) return 3;
  if (window === 'secondary') return 2;
  if (window === null || window.toSec <= slotStartSec) return 1;
  return window.fromSec <= slotStartSec ? 0 : 4;
}

/**
 * Se queda con el primer grupo que tenga candidatas, conservando su orden:
 *   0. Reservadas para el momento en el que empieza la canción.
 *   1. Propuestas sin reserva, o cuya reserva ya pasó sin que sonaran.
 *   2. Secundarias, como las de un artista propuesto.
 *   3. El resto del catálogo.
 *   4. Reservadas para más adelante, solo si no queda otra opción.
 *
 * Es un filtro previo y no un extra en la puntuación: con el sorteo ponderado y
 * la rotación entre listas, un extra podría dejar fuera lo que se ha pedido.
 */
export function filterByPriority<T extends { track: Track }>(
  candidates: readonly T[],
  priority: PriorityTracks | undefined,
  slotStartSec: number,
): readonly T[] {
  if (priority === undefined || priority.size === 0) return candidates;
  const groups: [T[], T[], T[], T[], T[]] = [[], [], [], [], []];
  for (const candidate of candidates) {
    groups[rankOf(candidate.track.uri, priority, slotStartSec)].push(candidate);
  }
  return groups.find((group) => group.length > 0) ?? candidates;
}
