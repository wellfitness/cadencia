# Plan de implementación: propuesta musical con asistente de IA

> **Para quien lo ejecute:** usar `superpowers:executing-plans` tarea a tarea, con los ajustes de Elena (sin worktrees, sin revisor entre tareas, una línea de resumen al cerrar cada una). Los pasos usan casillas (`- [ ]`).

**Objetivo:** que la persona pueda pedir a su asistente de IA una propuesta musical para su sesión y aplicarla en Cadencia, pegándola o mediante WebMCP.

**Arquitectura:** la lógica vive en `src/core/proposal/`, pura y compartida por las dos vías. El motor recibe canciones prioritarias con reserva opcional de tramo. La propuesta es estado temporal de `App`. WebMCP queda aislado en `src/integrations/webmcp/`.

**Tecnología:** React 18, TypeScript estricto, Tailwind 3, Vitest. Sin dependencias nuevas.

**Diseño:** `docs/superpowers/specs/2026-12-23-propuesta-musical-ia-webmcp-design.md`

## Restricciones globales

- Sin backend, sin claves y sin dependencias nuevas. `pnpm`, nunca `npm`.
- `src/core/` no importa de `src/ui/` ni de `src/integrations/`.
- Sin `any`. Lo desconocido entra como `unknown`.
- La cadencia sigue siendo el único filtro excluyente. Cero repeticiones y motor determinista.
- Cadencia no envía a la IA títulos, artistas, URIs, BPM de canciones, historial ni recuentos del catálogo.
- Tampoco envía peso, frecuencia cardíaca, FTP, potencia, edad, sexo, nombre de la ruta ni coordenadas.
- La propuesta nunca modifica `musicPreferences` ni llega a `cadenciaStore` o Drive.
- Máximos: 100 canciones, 30 artistas, 200 caracteres por texto, 24 tramos y 1.500 caracteres de resumen.
- Herramientas WebMCP: 30 caracteres por nombre, 500 por descripción y 150 por parámetro.
- «WebMCP» y «JSON» no aparecen en la interfaz. Sin emojis. Comillas «...».
- Código en inglés, comentarios y commits en castellano. Cada commit termina con `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Puntos de atención para la revisión

1. **La IA junta artistas** («Mark Ronson ft. Bruno Mars», «Queen & David Bowie»). Debe encontrar la canción. Tarea 4.
2. **Título sin letras ni números** («???»). No debe coincidir con cualquier otra canción ni romper la búsqueda. Tarea 4.
3. **La respuesta pegada trae varias llaves**, como un ejemplo antes de la propuesta. Debe usarse la última propuesta válida. Tarea 2.
4. **La herramienta se llama dos veces seguidas** antes de que React repinte. Debe quedar la última propuesta. Tarea 7.
5. **La persona quita la propuesta después de cambiar canciones a mano.** También debe pedir confirmación. Tarea 7.

## Archivos

| Archivo | Responsabilidad |
|---|---|
| `src/core/proposal/types.ts` | Tipos y límites |
| `src/core/proposal/parse.ts` | Validar y extraer del texto pegado |
| `src/core/proposal/brief.ts` | Tramos y resumen de la sesión |
| `src/core/proposal/requestText.ts` | Texto que se copia |
| `src/core/proposal/resolve.ts` | Buscar en el catálogo activo |
| `src/core/proposal/index.ts` | Exportaciones |
| `src/core/matching/priority.ts` | Orden de prioridad por tramo |
| `src/ui/state/aiProposal.ts` | Preferencias efectivas y validación de lo guardado |
| `src/integrations/webmcp/index.ts` | Registro en el navegador |
| `src/ui/hooks/useWebMcpTools.ts` | Definición de las dos herramientas |
| `src/ui/components/AiProposalCard.tsx` | Tarjeta |

Cada prueba nueva va junto a su archivo, con el sufijo `.test.ts` o `.test.tsx`.

---

### Tarea 1: Prueba caducada

Hoy falla 1 de las 1.098 pruebas, en `src/integrations/gdrive/sync.test.ts` («Caso B»). Sus fechas fijas de mayo de 2026 ya superan los 30 días tras los que se purgan los borrados. El código funciona bien. Se fija el reloj de la prueba, sin tocar lo que comprueba.

- [ ] **Paso 1:** trabajar directamente en `main`, por decisión de Elena (23-dic-2026). Sin `git push`.
- [ ] **Paso 2:** commit del diseño y de este plan, `docs: diseño y plan de la propuesta musical con IA`.
- [ ] **Paso 3:** en «Caso B», `vi.useFakeTimers({ toFake: ['Date'] })` y `vi.setSystemTime(new Date('2026-05-15T12:00:00Z'))` al empezar. Restaurar con `vi.useRealTimers()` en `afterEach`. No cambiar ninguna aserción.
- [ ] **Paso 4:** `pnpm vitest run src/integrations/gdrive/sync.test.ts` → 10 pruebas en verde.
- [ ] **Paso 5:** commit `test(sync): fijar el reloj en la prueba de borrados`.

---

### Tarea 2: Formato y lectura de la propuesta (TDD)

**Archivos:** crear `types.ts`, `parse.ts`, `index.ts` y `parse.test.ts` en `src/core/proposal/`.

**Produce:**

```ts
export const PROPOSAL_LIMITS = { songs: 100, artists: 30, textLength: 200 } as const;
export interface ProposedSong { title: string; artist: string; section?: number }
export interface MusicProposal {
  genres: MacroGenreId[];
  allEnergetic?: boolean;
  songs: ProposedSong[];
  artists: string[];
}
export type ProposalError =
  | 'not_found' | 'empty' | 'too_many_songs' | 'too_many_artists' | 'text_too_long';
export type ParseProposalResult =
  | { ok: true; proposal: MusicProposal; ignoredCount: number }
  | { ok: false; error: ProposalError };
export function parseMusicProposal(input: unknown): ParseProposalResult;
export function extractProposalFromText(text: string): ParseProposalResult;
```

Reglas que las firmas no fijan:

- `ignoredCount` suma géneros desconocidos, canciones sin título o artista y artistas que no son texto.
- Se recortan espacios y se eliminan repetidos en géneros y artistas. Los géneros se comparan en minúsculas con los ids de `MACRO_GENRES`.
- `section` solo se conserva si es un entero mayor o igual que 1.
- `empty` si no queda género, canción, artista ni `allEnergetic` booleano. `not_found` si la entrada no es un objeto.
- La extracción recorre las llaves equilibradas teniendo en cuenta las comillas, prueba cada bloque de nivel superior y devuelve el último válido. Si ninguno lo es, devuelve el error del último objeto leído, o `not_found`.

- [ ] **Paso 1: pruebas que fallan**

| Prueba | Entrada | Esperado |
|---|---|---|
| propuesta completa | `{genres:['rock'],allEnergetic:true,songs:[{title:' Jump ',artist:'Van Halen',section:2}],artists:['Queen']}` | `ok`, título `'Jump'`, `section` 2, `ignoredCount` 0 |
| campos ausentes | `{songs:[{title:'Jump',artist:'Van Halen'}]}` | `genres` y `artists` vacíos, sin clave `allEnergetic` |
| género desconocido | `{genres:['ROCK','reggaeton']}` | `genres` `['rock']`, `ignoredCount` 1 |
| BPM y URI | canción con `bpm:120, uri:'x'` | la canción solo tiene `title` y `artist` |
| tramo inválido | `section` 0, 1.5 y `'2'` | canción conservada sin `section` |
| límites | 100 y 101 canciones, 30 y 31 artistas, 200 y 201 caracteres | válido en el límite y error correspondiente al superarlo |
| vacío | `{}`, `{songs:[]}`, `{genres:['x']}` | `empty` |
| no es objeto | `null`, `[]`, `'hola'`, `3` | `not_found` |
| bloque de código con texto | «Aquí tienes:» + bloque + «¡Disfruta!» | `ok` |
| varias llaves | ejemplo válido con «A» y después propuesta con «B» | usa «B» |
| llaves dentro de un título | `{"songs":[{"title":"a } b {","artist":"X"}]}` | título intacto |
| texto normal o JSON cortado | `'hola'`, `'{"songs":['` | `not_found` |

- [ ] **Paso 2:** `pnpm vitest run src/core/proposal/parse.test.ts` → falla porque no existe el módulo.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** misma orden → en verde.
- [ ] **Paso 5:** commit `feat(proposal): validar y extraer propuestas musicales`.

---

### Tarea 3: Resumen de la sesión y petición (TDD)

**Archivos:** crear `brief.ts`, `requestText.ts`, `brief.test.ts` y `requestText.test.ts` en `src/core/proposal/`. Ampliar `index.ts`.

**Produce:**

```ts
export const MAX_SECTIONS = 24;
export interface SessionSection {
  index: number;                 // empieza en 1
  startSec: number;
  durationSec: number;
  zone: HeartRateZone;
  cadenceProfile: CadenceProfile;
  terrain: 'up' | 'down' | 'flat' | null;
}
export interface SessionBrief {
  sport: Sport;
  totalMinutes: number;
  songsNeeded: number;
  sections: SessionSection[];
  tempoRanges: { zone: HeartRateZone; cadenceProfile: CadenceProfile; ranges: [number, number][] }[];
}
export function buildSessionSections(segments: readonly ClassifiedSegment[]): SessionSection[];
export function sectionsKey(sections: readonly SessionSection[]): string;
export function buildSessionBrief(segments: readonly ClassifiedSegment[], songsNeeded: number): SessionBrief;
export function formatSessionBrief(brief: SessionBrief): string;
export function buildRequestText(brief: SessionBrief, wish: string): string;
```

Reglas:

- El perfil es el de `getZoneCriteria(zone, profile, sport).cadenceProfile`. Se unen bloques seguidos con la misma zona y ese mismo perfil.
- Con más de 24 tramos, se une el más corto con el vecino de menor diferencia de zona. En empate de duración gana el primero, y en empate de vecino, el anterior. Después se vuelven a unir los iguales contiguos. Zona y perfil son los que más segundos acumulan, y en empate los que aparecen antes.
- `terrain` es `null` si la distancia es 0. Sube desde un 2 % de pendiente media y baja desde un −2 %.
- `ranges` sale de `cadenceMin` a `getPrimaryCadenceMax` y de `getAlternativeBpmRange`, redondeado.
- `sectionsKey` incluye inicio, duración, zona y perfil de cada tramo.
- `formatSessionBrief` usa una línea por tramo, por ejemplo `3. 4 min, Z5, climb, sube`, e incluye los ids de `MACRO_GENRES`.

Contenido del texto de la petición, en este orden:

```
Ayúdame a elegir la música de mi sesión de cardio.
Lo que me apetece: {wish}

{formatSessionBrief}

Cómo hacerlo:
- Si tienes acceso a mi Spotify, ten en cuenta lo que suelo escuchar. Si no lo tienes, básate en lo que te cuento y no des por hecho mis gustos.
- Propón el doble de canciones de las necesarias, hasta un máximo de 100, porque algunas no estarán en mi catálogo.
- Si una canción va especialmente bien en un tramo, indica su número en "section". Si no, omite ese campo.
- Usa los rangos de BPM como orientación. No me des los BPM de las canciones.
- Responde solo con un bloque JSON con este formato:
{"genres":["rock"],"allEnergetic":false,"songs":[{"title":"Título","artist":"Artista","section":1}],"artists":["Artista"]}
- En "genres" usa solo los géneros de la lista. "genres", "allEnergetic" y "artists" son opcionales.
```

La línea «Lo que me apetece» se omite si `wish` está vacío.

- [ ] **Paso 1: pruebas que fallan**
  - Bloques Z2, Z2, Z4, Z2 → 3 tramos en orden, con índices 1, 2 y 3 y duraciones sumadas.
  - Carrera con perfiles distintos y la misma zona → 1 tramo.
  - 60 bloques alternos → como máximo 24 tramos, la duración total no cambia, no hay huecos y dos llamadas dan el mismo resultado.
  - Tramo de 1.000 m con +30, −30 y +5 m → `up`, `down` y `flat`. Sesión sin distancia → `null`.
  - `tempoRanges` de Z3 `flat` en bici → dos rangos iguales a los que da `getZoneCriteria`.
  - Resumen de 24 tramos con las 6 zonas → `length <= 1500`.
  - Privacidad: con `avgPowerWatts: 98765`, `startLat: 42.123456` y `startLon: -8.654321`, ninguno de esos números aparece en el resumen ni en la petición.
  - La petición con deseo lo incluye, y sin deseo no contiene «Lo que me apetece».
  - El ejemplo JSON de la petición pasa `extractProposalFromText`.
- [ ] **Paso 2:** `pnpm vitest run src/core/proposal` → fallan las nuevas.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** misma orden → en verde.
- [ ] **Paso 5:** commit `feat(proposal): resumen de sesión y petición para el asistente`.

---

### Tarea 4: Búsqueda en el catálogo (TDD)

**Archivos:** crear `resolve.ts` y `resolve.test.ts` en `src/core/proposal/`. Añadir `TimeWindow` a `src/core/matching/types.ts` y exportarlo.

**Consume:** `MusicProposal`, `SessionSection`, `cleanTitleForDedup`, `normalizeArtistsForDedup`, `dedupKey`, `passesCadenceFilter`.

**Produce:**

```ts
// matching/types.ts
export interface TimeWindow { fromSec: number; toSec: number }

// proposal/resolve.ts
export interface ResolvedProposal {
  /** URI -> intervalo reservado, o null si puede sonar en cualquier tramo. */
  priorityTracks: ReadonlyMap<string, TimeWindow | null>;
  /** Por posición en proposal.songs. null = no está en el catálogo activo. */
  songUris: readonly (string | null)[];
}
export function resolveProposal(
  proposal: MusicProposal, pool: readonly Track[], sections: readonly SessionSection[],
): ResolvedProposal;
export function countFittingSongs(
  resolved: ResolvedProposal, pool: readonly Track[], segments: readonly ClassifiedSegment[],
): number;
```

Reglas:

- Se compara `cleanTitleForDedup` sin espacios. Si queda vacío, la canción no se encuentra.
- El artista coincide completo o por partes, separando por `,`, `;`, `&`, `feat`, `ft`, `featuring`, `con`, `with` y `x` como palabra suelta.
- Entre versiones gana `source === 'user'` y después el orden del catálogo.
- Los artistas propuestos añaden una versión por `dedupKey`, sin duplicar canciones ya elegidas.
- Una canción propuesta dos veces conserva la primera reserva de tramo que exista. Un tramo inexistente equivale a `null`.
- `countFittingSongs` cuenta URIs distintas de `songUris` que encajan en cadencia en algún bloque.

- [ ] **Paso 1: pruebas que fallan**
  - «Devuélveme a mi chica» y «devuelveme a mi chica» coinciden. También `Don’t` con `Don't`, y «Born in the U.S.A.» con «Born in the USA».
  - Mismo título con otro artista → `null`.
  - «Mark Ronson ft. Bruno Mars», «Queen & David Bowie» y «Earth, Wind & Fire» encuentran su canción.
  - Título «???» → `null`, aunque el catálogo tenga otra canción titulada «!!!».
  - Original y remasterizada → una sola URI. Si una es propia, gana la propia.
  - Artista con tres canciones, una de ellas en dos versiones → 3 URIs con valor `null`.
  - `section: 2` → intervalo exacto del segundo tramo. `section: 99` → `null`.
  - Canción repetida, primero sin tramo y luego con `section: 1` → queda reservada para el 1.
  - Una canción de 87 BPM encaja en Z3 `flat` y una de 250 BPM no → `countFittingSongs` devuelve 1.
- [ ] **Paso 2:** `pnpm vitest run src/core/proposal/resolve.test.ts` → falla.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** misma orden → en verde.
- [ ] **Paso 5:** commit `feat(proposal): buscar la propuesta en el catálogo activo`.

---

### Tarea 5: Prioridad en el motor y en la firma (TDD)

**Archivos:** crear `src/core/matching/priority.ts` y `priority.test.ts`. Modificar `match.ts`, `signature.ts` y sus pruebas.

**Produce:**

```ts
export type PriorityTracks = ReadonlyMap<string, TimeWindow | null>;
export function filterByPriority<T extends { track: Track }>(
  candidates: readonly T[], priority: PriorityTracks | undefined, slotStartSec: number,
): readonly T[];
// MatchOptions
priorityTracks?: PriorityTracks;
// computeMatchSignature: quinto parámetro opcional
priorityTracks?: PriorityTracks
```

`filterByPriority` devuelve el primer grupo que no esté vacío:

1. Reservadas cuyo intervalo cumple `fromSec <= slotStartSec < toSec`.
2. Prioritarias con `null` o con `toSec <= slotStartSec`.
3. No prioritarias.
4. Reservadas para más adelante.

Se aplica en la primera regla de `chooseTrack`, sobre `freshCandidates` y antes de `filterByLeastPreviousUsage`. El inicio es `seg.startSec` en modo continuo y `seg.startSec + coveredSec` en modo por bloques. Las reglas 2 y 3 no cambian.

La firma añade `#prio:` con las URIs ordenadas y sus intervalos solo si hay prioridades.

- [ ] **Paso 1: pruebas que fallan**
  - `filterByPriority`: una prueba por grupo, los dos límites del intervalo y devolución de la misma referencia sin prioridades.
  - Una prioritaria con peor puntuación gana a una normal, con semilla y sin ella.
  - Una prioritaria que no encaja en cadencia no se elige si hay otra que encaja.
  - Una reservada para el segundo bloque suena en el segundo y no en el primero, en ambos modos.
  - Una prioritaria con usos en `previousUsageCount` gana a una normal sin usos.
  - Con 10 bloques, 3 prioritarias y 20 normales → 10 URIs distintas.
  - Misma semilla y prioridades → resultado idéntico.
  - `priorityTracks` ausente o vacío → mismo resultado y misma firma que hoy.
  - La firma cambia al variar una URI o un intervalo, pero no al variar el orden de inserción.
- [ ] **Paso 2:** `pnpm vitest run src/core/matching` → fallan las nuevas.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** misma orden → en verde, incluidas todas las anteriores sin modificarlas.
- [ ] **Paso 5:** commit `feat(matching): priorizar canciones propuestas y reservar tramos`.

---

### Tarea 6: Estado temporal (TDD)

**Archivos:** crear `src/ui/state/aiProposal.ts` y su prueba, más `src/ui/state/wizardStorage.test.ts`. Modificar `wizardStorage.ts`.

**Produce:**

```ts
export interface StoredProposal { proposal: MusicProposal; sectionsKey: string }
export function parseStoredProposal(value: unknown): StoredProposal | null;
export function effectivePreferences(base: MatchPreferences, stored: StoredProposal | null): MatchPreferences;
export function proposalForSections(stored: StoredProposal, currentKey: string): MusicProposal;
// WizardState
aiProposal?: StoredProposal;
```

- `effectivePreferences` conserva la semilla. Sustituye géneros solo si la propuesta trae alguno, y energía solo si está definida. Sin cambios devuelve `base`, la misma referencia.
- `proposalForSections` quita todos los `section` si la clave no coincide.
- `loadWizardState` elimina un `aiProposal` corrupto y conserva el resto del progreso.

- [ ] **Paso 1: pruebas que fallan** para cada regla anterior, más ida y vuelta por `sessionStorage` y carga de un estado antiguo sin el campo.
- [ ] **Paso 2:** `pnpm vitest run src/ui/state` → fallan las nuevas.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** misma orden → en verde.
- [ ] **Paso 5:** commit `feat(ui): guardar la propuesta solo durante la sesión`.

---

### Tarea 7: Tarjeta y conexión con la app

Interfaz, sin TDD estricto. Las pruebas de comportamiento se escriben en la misma tarea. **Antes de maquetar** se cargan las skills `frontend-design` y `web-quality-enforcer` y se lee `DESIGN.md`.

**Archivos:** crear `src/ui/hooks/useAiProposal.ts`, `src/ui/components/AiProposalCard.tsx` y sus pruebas. Modificar `App.tsx`, `MusicStep.tsx` y, si hace falta, `ResultStep.tsx`.

**Produce:**

```ts
export interface ProposalOutcome {
  status: 'applied' | 'needs_confirmation';
  proposedCount: number;
  notFound: number[];            // posiciones en proposal.songs, desde 0
  fittingCount: number;
}
export interface ActiveProposalView {
  proposal: MusicProposal;
  foundCount: number;
  fittingCount: number;
  playingCount: number;          // canciones propuestas que suenan en la lista actual
  missingSongs: ProposedSong[];
}
export interface AiProposalCardProps {
  brief: SessionBrief;
  active: ActiveProposalView | null;
  onApply: (proposal: MusicProposal) => ProposalOutcome;
  onRemove: () => void;
}
```

`useAiProposal` reúne estado, resolución memoizada, confirmación pendiente y las acciones `apply`, `remove`, `confirmPending`, `cancelPending` y `clear`. Así `App.tsx`, que ya tiene 1.139 líneas, solo lo conecta.

Conexión:

- Las preferencias efectivas y `priorityTracks` sustituyen a `musicPreferences` en la firma, el motor, `MusicStep` y `ResultStep`.
- El efecto que guarda en `cadenciaStore` sigue usando `musicPreferences`. **No se toca.**
- `apply` y `remove` calculan la firma resultante. Si cambia y `replacedIndices` no está vacío, queda pendiente de confirmar. Dos llamadas seguidas dejan la última.
- `clear` se llama en `handleSourceTypeSelect` cuando cambia la rama y en `handleResetWizard`. En `handleRouteProcessed`, solo si cambia `sectionsKey`.
- Con propuesta que cambie géneros o energía, el resumen de preferencias añade: «Ahora manda la propuesta de tu asistente. Tus preferencias guardadas no cambian.»

Los textos de la tarjeta son los del apartado 4 del diseño. Los que faltaban:

| Momento | Texto |
|---|---|
| Copiado | «Petición copiada. Pégala en tu asistente.» |
| No se puede copiar | «No hemos podido copiarla. Selecciona el texto y cópialo.» |
| `not_found` y `empty` | «No encontramos una propuesta en ese texto. Pega la respuesta completa de tu asistente.» |
| Demasiadas canciones o artistas | «La propuesta es demasiado larga. Pide a tu asistente un máximo de 100 canciones y 30 artistas.» |
| Texto demasiado largo | «Algún título o artista es demasiado largo. Pide a tu asistente que revise la propuesta.» |
| Ninguna encontrada | «Ninguna de estas canciones está en tu catálogo. Puedes subir una lista tuya que las incluya.» |
| Ninguna encaja | «Están en tu catálogo, pero no coinciden con el ritmo de esta sesión.» |
| Confirmar, título | «Has cambiado canciones a mano» |
| Confirmar, mensaje | «Si continúas, crearemos una lista nueva y perderás esos cambios.» |
| Confirmar, botones | «Continuar» y «Conservar mi lista» |

- [ ] **Paso 1:** implementar `useAiProposal` y conectarlo en `App`.
- [ ] **Paso 2:** implementar la tarjeta con etiquetas reales, errores con `role="alert"` y resultado con `role="status"`.
- [ ] **Paso 3:** pruebas del hook con `renderHook`:
  - aplicar sin cambios manuales → `applied`
  - aplicar con cambios manuales → `needs_confirmation` y propuesta activa sin cambiar
  - confirmar y cancelar
  - quitar con cambios manuales → pide confirmación
  - dos llamadas seguidas → queda la segunda
  - cambia el catálogo y aparece una canción que faltaba → sube `foundCount`
- [ ] **Paso 4:** pruebas de la tarjeta: copia el texto de `buildRequestText`, muestra el texto si falla el portapapeles, muestra el error al pegar «hola», llama a `onApply` con una respuesta válida y enseña las canciones que faltan.
- [ ] **Paso 5:** `pnpm vitest run src/ui` y `pnpm typecheck` → en verde.
- [ ] **Paso 6:** comprobar en el navegador a 360 y 1280 px: aplicar, quitar, confirmar, recargar la página, ir a `/preferencias` y volver. Las preferencias guardadas en `localStorage` no cambian. Sin desbordamiento horizontal, zonas táctiles de 44 px y uso completo con teclado.
- [ ] **Paso 7:** commit `feat(ui): pedir y aplicar propuestas de un asistente de IA`.

---

### Tarea 8: WebMCP

**Antes de programar,** volver a consultar la [guía de Chrome](https://developer.chrome.com/docs/ai/webmcp/imperative-api) y la [de OpenAI](https://learn.chatgpt.com/docs/webmcp), porque la API está cambiando.

**Archivos:** crear `src/integrations/webmcp/index.ts`, `src/ui/hooks/useWebMcpTools.ts` y sus pruebas. Modificar `MusicStep.tsx`.

**Produce:**

```ts
export interface AgentTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: unknown) => Promise<unknown>;
}
/** Registra las herramientas si el navegador lo admite. Devuelve cómo retirarlas. */
export function registerAgentTools(tools: readonly AgentTool[]): () => void;

export function useWebMcpTools(args: {
  brief: SessionBrief;
  onApply: (proposal: MusicProposal) => ProposalOutcome;
}): void;
```

- Solo se usa `document.modelContext`, con `AbortSignal` para retirar. Sin soporte o con error no ocurre nada visible.
- El hook se usa en `MusicStep`, así que las herramientas desaparecen al salir. Lee los valores actuales con refs para no registrar de nuevo en cada repintado.
- `get_session_music_brief` no tiene parámetros, lleva `readOnlyHint: true` y devuelve `formatSessionBrief(brief)`.
- `propose_music` recibe el formato de `MusicProposal` y valida con `parseMusicProposal`.
- Las posiciones que se devuelven a la IA empiezan en 1. Respuestas:

```ts
{ status: 'applied', found: 23, proposed: 30, notFound: [4, 9], fitsTempo: 20 }
{ status: 'needs_confirmation', message: 'La persona ha cambiado canciones a mano. Pídele que confirme en la página.' }
{ status: 'invalid', error: 'too_many_songs' }
```

- La descripción de `propose_music` indica usar los gustos de Spotify si hay acceso, no inventar BPM, proponer el doble de lo necesario y que cada llamada sustituye a la anterior.

- [ ] **Paso 1:** implementar la integración y el hook.
- [ ] **Paso 2:** pruebas con `modelContext` simulado:
  - registra dos herramientas y las retira al desmontar
  - un repintado no vuelve a registrar
  - sin API y con registro rechazado no lanza errores
  - los tres estados de respuesta, con posiciones desde 1
  - ninguna respuesta contiene títulos, artistas ni URIs
  - nombres, descripciones y parámetros respetan los límites
- [ ] **Paso 3:** `pnpm vitest run src/integrations/webmcp src/ui/hooks` → en verde.
- [ ] **Paso 4:** prueba manual en Chrome con `chrome://flags/#enable-webmcp-testing`. Si no se puede hacer, se declara como no comprobada.
- [ ] **Paso 5:** commit `feat(webmcp): ofrecer la sesión a asistentes compatibles`.

---

### Tarea 9: Documentación y cierre

- [ ] **Paso 1:** en `docs/PROJECT_DETAILS.md`, explicar la prioridad y la reserva de tramo en «Algoritmo de matching», y añadir «Propuesta musical con asistente de IA» en integraciones, con qué se envía y qué no. En `CLAUDE.md`, añadir `proposal/` y `webmcp/` al árbol.
- [ ] **Paso 2:** ejecutar en paralelo `pnpm typecheck`, `pnpm lint`, `pnpm vitest run src/core`, `pnpm vitest run src/ui` y `pnpm vitest run src/integrations`. Todo en verde.
- [ ] **Paso 3:** `pnpm build` termina sin errores.
- [ ] **Paso 4:** comparar `git diff a30d7bc..HEAD --stat` con la lista de archivos. Nada fuera de alcance ni dependencias nuevas.
- [ ] **Paso 5:** commit `docs: documentar la propuesta musical con IA`.
- [ ] **Paso 6:** pasar `revisor` y, cuando termine, `seguridad`. Enseñar el acta completa a Elena.
- [ ] **Paso 7:** pruebas de Elena con sus cuentas: copiar y pegar con un asistente conectado a Spotify, y ChatGPT de escritorio.

Sin `git push`, sin juntar con `main` y sin desplegar hasta que Elena lo pida.
