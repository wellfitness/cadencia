/**
 * PRNG determinista para introducir variedad controlada en la seleccion de
 * tracks por segmento. La función `matchTracksToSegments` sigue siendo pura
 * dada una semilla: misma `(segmentos, tracks, preferences, seed)` -> mismo
 * resultado. Sin semilla, comportamiento legacy (top-1, totalmente
 * determinista) — los tests historicos siguen pasando intactos.
 *
 * Algoritmo: mulberry32. Pequeño (5 lineas), distribucion uniforme, periodo
 * 2^32 (suficiente para una playlist de cientos de slots).
 *
 * Por slot usamos una sub-semilla `hashSeed(seed, slotIndex)` para que dos
 * sesiones con la misma semilla produzcan exactamente la misma asignacion
 * tramo a tramo, pero los streams de cada tramo sean independientes — no
 * basta con avanzar el mismo PRNG porque los slots tienen distintos pools
 * de candidatos y avanzariamos a diferente ritmo.
 */

export type Prng = () => number;

/**
 * Genera una semilla aleatoria entera positiva de 32 bits para sembrar el
 * motor de matching y obtener variedad entre sesiones o regeneraciones.
 */
export function makeRandomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

export function mulberry32(seed: number): Prng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Mezcla seed + slotIndex en una sub-semilla descorrelada. Constante
 * 2654435761 = 0x9E3779B1, golden-ratio hash de Knuth, distribuye bien.
 *
 * Con seed=0, `seed ^ slotIndex = slotIndex` y la sub-semilla pierde su primer
 * termino, degradando la calidad del hash. La probabilidad de seed=0 saliendo
 * de Math.random() es ~2^-32, pero el `| 1` cuesta cero ciclos y elimina el
 * caso degenerado.
 */
export function hashSeed(seed: number, slotIndex: number): number {
  const safeSeed = seed === 0 ? 1 : seed;
  return (Math.imul(safeSeed ^ slotIndex, 2654435761) ^ (slotIndex << 13)) >>> 0;
}

/**
 * Sampling ponderado por score entre los top-K candidatos (ya ordenados
 * desc). Los pesos se normalizan a `(score - minScore) + weightFloor` con un
 * suelo suave (0.12) para que todos los candidatos de la ventana tengan una
 * probabilidad real de salir elegidos sin perder la preferencia por los de
 * mayor puntuacion, e incluso en empates a score=0 cada candidato tenga
 * probabilidad no nula.
 */
export function pickWeightedFromTopK<T extends { score: number }>(
  candidates: readonly T[],
  prng: Prng,
  k: number,
): T | null {
  if (candidates.length === 0) return null;
  const top = candidates.slice(0, Math.min(k, candidates.length));
  const minScore = Math.min(...top.map((c) => c.score));
  const weightFloor = 0.12;
  const weights = top.map((c) => Math.max(0, c.score - minScore) + weightFloor);
  const total = weights.reduce((a, b) => a + b, 0);
  let r = prng() * total;
  for (let i = 0; i < top.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return top[i]!;
  }
  return top[top.length - 1] ?? null;
}
