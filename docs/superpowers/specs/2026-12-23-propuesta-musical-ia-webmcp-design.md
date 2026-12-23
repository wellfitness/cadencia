# Propuesta musical con asistente de IA (WebMCP + copiar y pegar)

**Fecha:** 23 de diciembre de 2026
**Estado:** aprobado por Elena el 23 de diciembre de 2026, sin exclusiones de estilos en esta versión. Incorpora su decisión de que el agente use su propio Spotify y Cadencia no envíe canciones
**Tamaño:** proyecto mediano (motor, estado del asistente por pasos, una integración nueva y una tarjeta en el paso Música)

## 1. Intención

Que una persona pueda pedirle a su asistente de IA habitual (ChatGPT, Claude, Gemini o un agente propio) que le ayude a personalizar la música de su sesión, sin que Cadencia tenga servidor, cuentas ni claves.

La IA aporta el gusto. Si tiene conexión propia con el Spotify de la persona, puede basarse en lo que escucha de verdad. Cadencia le explica cómo es la sesión y sigue poniendo el ritmo, porque comprueba qué canción encaja en cada tramo.

### Objetivos

- Funcionar con cualquier IA desde el primer día mediante copiar y pegar.
- Funcionar sin copiar nada en los asistentes que ya admiten WebMCP.
- Que las dos vías pasen por la misma lógica y den el mismo resultado.
- Aprovechar los gustos que el agente ya conoce, incluida su propia conexión con Spotify si existe.
- Que la IA pueda reservar una canción para un momento concreto, como la subida más dura.
- Que aplicar una propuesta sea visible y se pueda quitar con un clic.

### Fuera de alcance

- Servidor MCP propio, local o remoto.
- Llamar a la API de ningún proveedor de IA o pedir claves.
- Que la IA cree la lista en Spotify, edite tramos, cambie el entrenamiento o toque el catálogo.
- Buscar en Spotify canciones que no estén en el catálogo activo.
- Búsqueda aproximada de títulos con faltas de ortografía.

### Lo que lo convertiría en un fracaso

- Que la IA modifique en silencio preferencias guardadas o las suba a Drive.
- Que se pierdan cambios manuales de la lista sin avisar.
- Que se envíen peso, frecuencia cardíaca, FTP, edad, sexo, nombre de la ruta o coordenadas.
- Que los BPM salgan de la IA y no de nuestros datos.

## 2. Enfoques considerados

| Enfoque | Ventaja | Coste | Decisión |
|---|---|---|---|
| **WebMCP + copiar y pegar** | Sin servidor, vale para cualquier IA | La API de WebMCP aún cambia | **Elegido por Elena** |
| Solo WebMCP | Menos interfaz | Hoy serviría sobre todo en ChatGPT de escritorio | Descartado |
| MCP local | Herramientas reales en Claude de escritorio | Instalación técnica y no ve los datos del navegador | Descartado |
| MCP remoto | Conexión cómoda | Exige backend | Descartado, incumple la norma 1 del proyecto |

### Qué canciones ve la IA

| Opción | Ventaja | Coste | Decisión |
|---|---|---|---|
| **El agente usa su Spotify y Cadencia no envía canciones** | Propuestas personales sin que Cadencia pase contenido de Spotify a una IA | Algunas propuestas no estarán en el catálogo activo | **Elegida por Elena** |
| Cadencia envía canciones candidatas | Más acierto | Contradice el texto de la política de Spotify | Descartada |

## 3. Restricciones comprobadas (23-dic-2026)

- **WebMCP es experimental.** Chrome lo tiene en prueba de origen desde la versión 149, con una prórroga solicitada hasta la 166 ([Chrome Status](https://chromestatus.com/feature/5117755740913664)). La API actual es `document.modelContext.registerTool()`.
- **La API va a cambiar.** El [documento de cambios acordados con Mozilla](https://github.com/webmachinelearning/webmcp/pull/375) mueve el registro a `window.toolManager`, con cuestiones todavía abiertas.
- **ChatGPT de escritorio lo admite** en su navegador integrado ([documentación](https://learn.chatgpt.com/docs/webmcp)). No hay confirmación para Claude, ni fecha para Gemini en Chrome.
- **Tamaños recomendados por [Chrome](https://developer.chrome.com/docs/ai/webmcp/secure-tools).** 500 caracteres por descripción de herramienta, 150 por parámetro, 30 por nombre y 1.500 por respuesta.
- **Spotify prohíbe introducir su contenido en un modelo de IA** ([política](https://developer.spotify.com/policy.md), cláusula 14, versión del 7 de enero de 2027). El catálogo y los CSV de Exportify proceden de Spotify.

### Qué hacemos con la política de Spotify

Ni el texto para copiar ni las herramientas incluyen títulos, artistas, URIs, BPM de canciones, historial o recuentos por género del catálogo. La respuesta dice cuántas propuestas se han encontrado y la posición de las que faltan.

La conexión que el agente tenga con Spotify es suya y de la persona. Cadencia no la configura, no la comprueba y no recibe sus claves. La petición solo le sugiere usarla si existe. Lo que vuelve a Cadencia son títulos y artistas propuestos.

Queda un margen que no controlamos. Un asistente que vea la página puede leer las canciones en pantalla. Esta es nuestra lectura prudente de la política, no una confirmación de Spotify ni una valoración legal.

## 4. Cómo se usa

Tarjeta nueva en el paso Música, debajo de «De dónde sale tu música». Textos aprobados con el diseño:

```
┌ Pide ayuda a tu asistente de IA ───────────────────────────┐
│ Cuéntale qué te apetece escuchar y trae aquí su propuesta. │
│ Cadencia buscará esas canciones en tu catálogo y las       │
│ colocará donde encajen con tu ritmo.                       │
│                                                            │
│ ¿Qué te apetece hoy? (opcional)                            │
│ [ Rock de los 80, alegre y para cantar                   ] │
│                                                            │
│ [ Copiar petición ]                                        │
│ Incluye los tramos de tu sesión, no tus datos físicos.     │
│ Si tu asistente está conectado a tu Spotify, le pediremos  │
│ que tenga en cuenta lo que sueles escuchar.                │
│                                                            │
│ Pega aquí la respuesta                                     │
│ [                                                        ] │
│ [ Aplicar propuesta ]                                      │
│ Si pides evitar un estilo, tu asistente no lo propondrá,   │
│ pero podría aparecer al completar la lista.                │
└────────────────────────────────────────────────────────────┘
```

Con una propuesta aplicada, la tarjeta muestra el resultado:

```
┌ Propuesta aplicada ────────────────────────────────────────┐
│ Encontradas 23 de 30 canciones. 14 suenan en tu lista.     │
│ Géneros para esta sesión: Rock, Pop                        │
│ ▸ Ver las 7 que no están en tu catálogo                    │
│ Puedes subir una lista tuya que las incluya.               │
│ [ Quitar propuesta ]                                       │
└────────────────────────────────────────────────────────────┘
```

Con WebMCP, la persona abre Cadencia en el navegador de su asistente, llega al paso Música y se lo pide hablando. La misma tarjeta muestra el resultado.

En la interfaz no aparecen las palabras «WebMCP» ni «JSON».

## 5. Formato de la propuesta

Un único formato para las dos vías:

```ts
interface MusicProposal {
  genres: MacroGenreId[];      // ids de MACRO_GENRES
  allEnergetic?: boolean;      // ausente = se respeta la preferencia guardada
  songs: {
    title: string;
    artist: string;
    section?: number;          // tramo del resumen, empezando en 1
  }[];
  artists: string[];
}
```

- `parseMusicProposal(input: unknown)` valida y devuelve un resultado tipado, sin lanzar excepciones.
- Todos los campos son opcionales en la entrada, pero tiene que quedar al menos una decisión útil.
- Máximo 100 canciones, 30 artistas y 200 caracteres por texto. Lo que supere el máximo produce un error claro, no un recorte silencioso.
- Un `section` que no existe se ignora y la canción se conserva sin tramo asignado.
- Un género desconocido se ignora y se comunica. No invalida el resto.
- Los campos desconocidos, incluidos BPM y URIs, se ignoran.
- `extractProposalFromText(text)` admite la respuesta con texto alrededor o en un bloque de código.
- Cada propuesta sustituye a la anterior. No se acumulan.

### Resumen de la sesión y petición

`buildSessionBrief(segments)` devuelve los tramos **en orden**. Cada uno lleva número, minutos, zona, perfil de cadencia y, si viene de un GPX, si sube, baja o es llano. Aparte van el deporte, la duración, las canciones necesarias, el rango de BPM de cada combinación de zona y perfil, y los géneros admitidos.

- Los bloques seguidos con la misma zona y perfil forman un solo tramo.
- El máximo es de 24 tramos. Si hay más, se une el más corto con el vecino de zona más parecida hasta llegar al máximo. El tramo resultante usa la zona y el perfil que más tiempo ocupan.
- El resultado es determinista y cabe en 1.500 caracteres.

`buildRequestText(brief, wish)` añade lo que ha escrito la persona e indica a la IA que:

1. Use los gustos y el historial de Spotify a los que ya tenga acceso. Si no tiene, que se base en lo que la persona le cuente, sin fingir que los conoce.
2. Proponga más canciones de las necesarias, porque algunas no estarán en el catálogo.
3. Reserve canciones para tramos concretos cuando tenga sentido.
4. No invente BPM y responda en el formato indicado.

La descripción de `propose_music` recoge las mismas indicaciones en versión breve.

## 6. Búsqueda en el catálogo

`resolveProposal(proposal, pool)` trabaja sobre `livePool`, por lo que ya respeta la fuente elegida, las canciones descartadas y las excluidas.

- **Canción:** coincide el título normalizado y al menos un artista. Se reutiliza la normalización de `duplicates.ts` y se compara sin espacios, para que «U.S.A.» y «USA» coincidan.
- **Artista:** entran todas sus canciones del catálogo activo, por detrás de las canciones concretas.
- **Versiones repetidas:** se elige una sola por canción, primero la de listas propias y después la primera del catálogo. Así no suena dos veces el mismo tema con distinta URI.
- **Resultado:** URIs prioritarias y posiciones de las canciones no encontradas.

**Prueba rápida de viabilidad.** De 40 éxitos internacionales elegidos por Claude, el catálogo predefinido contiene los 40. De 10 canciones de pop y rock español, contiene 4. Es una muestra pequeña y favorable, no una estimación general. Confirma que para gustos personales conviene subir listas propias.

## 7. Cambio en el motor

`MatchOptions` recibe `priorityTracks?: ReadonlyMap<string, TimeWindow | null | 'secondary'>`. La clave es la URI. El valor es el intervalo en segundos del tramo reservado, `null` si puede sonar en cualquiera, o `'secondary'` si procede de un artista propuesto.

La primera regla de `chooseTrack` mira solo canciones sin usar que encajan en cadencia, en este orden:

1. Las reservadas para el tramo en el que empieza la canción.
2. Las propuestas sin tramo y las reservadas cuyo tramo ya pasó sin que sonaran.
3. Las de los artistas propuestos.
4. Todas las demás, como ahora.

Una canción reservada para más adelante no se adelanta por ser prioritaria, y tampoco entra en los grupos siguientes mientras su tramo no haya pasado, salvo que no quede otra que encaje en cadencia.

Consecuencias:

- La cadencia sigue siendo el único filtro excluyente. Una canción propuesta que no encaja no suena.
- La regla de cero repeticiones no cambia.
- La rotación entre listas y la semilla se aplican dentro del grupo elegido.
- Reservar tramo es una preferencia, no una garantía. En rutas GPX, una canción larga puede cubrir entero un tramo corto.
- Sin `priorityTracks`, el resultado es idéntico al actual.
- `computeMatchSignature` incluye las URIs prioritarias ordenadas y sus intervalos. Si no hay, la firma no cambia, para no regenerar listas ya guardadas.

Se descarta sumar puntos en `scoreTrack`, porque el sorteo ponderado y la rotación previa podrían dejar fuera canciones pedidas expresamente.

## 8. Estado

La propuesta es **temporal y pertenece a la sesión**:

- Vive en `App` y se guarda en `wizardStorage` (`sessionStorage`) para sobrevivir a la conexión con Spotify. El campo es opcional y se valida al cargar.
- **No** modifica `musicPreferences`, así que no llega a `cadenciaStore` ni a Drive.
- `App` calcula unas preferencias efectivas. Los géneros y la energía de la propuesta sustituyen a los guardados mientras está activa. Si no los trae, se usan los guardados.
- Las preferencias efectivas alimentan el motor, la firma, el resumen de Música y las alternativas de «Otro tema» en Resultado.
- Las URIs se recalculan si cambia el catálogo activo. Subir un CSV puede hacer aparecer canciones que faltaban.
- Si se recalculan los tramos porque cambian los datos de la persona, la propuesta se conserva sin sus reservas de tramo.
- Se borra al procesar otra ruta, cambiar de tipo de sesión o crear otra lista.

**Quitar propuesta** recupera las preferencias guardadas y genera una lista nueva. No promete devolver exactamente la lista anterior.

**Cambios manuales.** Si hay canciones sustituidas a mano, la propuesta queda pendiente y la página pide confirmación con `ConfirmDialog`. Por WebMCP, la herramienta responde que falta esa confirmación en pantalla.

## 9. Herramientas WebMCP

Se registran solo en el paso Música con una ruta procesada, y se retiran al salir con `AbortSignal`.

| Herramienta | Qué hace | Respuesta |
|---|---|---|
| `get_session_music_brief` | Lee el resumen de la sesión. `readOnlyHint: true` | El resumen del apartado 5, con los tramos en orden |
| `propose_music` | Aplica una `MusicProposal` | Estado (`applied`, `needs_confirmation` o `invalid`), total encontrado, posiciones no encontradas y cuántas encajan en cadencia |

- El límite de 24 tramos mantiene el resumen dentro del tamaño recomendado.
- Las respuestas no repiten textos recibidos de la IA.
- `propose_music` no se marca como acción de consecuencias graves, porque es temporal y reversible.
- No hay herramienta para crear en Spotify.
- El resumen es el mismo que usa «Copiar petición».

## 10. Piezas

| Ruta | Responsabilidad |
|---|---|
| `src/core/proposal/` | Tipos, validación, extracción del texto, búsqueda en catálogo, resumen de sesión y texto de la petición. Puro |
| `src/core/matching/` | `priorityTracks` en el motor y en la firma |
| `src/integrations/webmcp/` | Detección de la API y registro. Único lugar que conoce `document.modelContext` |
| `src/ui/hooks/useWebMcpTools.ts` | Une las herramientas con el estado de `App` |
| `src/ui/components/AiProposalCard.tsx` | Tarjeta de copiar, pegar y resultado |
| `src/ui/App.tsx`, `MusicStep.tsx`, `ResultStep.tsx`, `wizardStorage.ts` | Conexión con el flujo actual |

Sin dependencias nuevas. Si WebMCP no existe o el registro falla, la tarjeta sigue funcionando y no se muestra ningún error. Cuando cambie la API, solo debería cambiar `src/integrations/webmcp/`.

## 11. Errores

| Situación | Qué ve la persona |
|---|---|
| El texto pegado no contiene una propuesta | «No encontramos una propuesta en ese texto. Pega la respuesta completa de tu asistente.» |
| Ninguna canción está en el catálogo | Se informa y se aplican los géneros, si los hay. Si no, la lista no cambia |
| Hay encontradas, pero ninguna encaja en cadencia | Se explica que no coinciden con el ritmo de esta sesión |
| No se puede copiar | El texto se muestra seleccionado para copiarlo a mano |

## 12. Verificación

**Con TDD**, por ser lógica pura:

- Validación, límites, campos desconocidos y extracción de texto.
- Búsqueda con tildes, apóstrofos, versiones, varios artistas y fuente propia.
- Resumen con tramos en orden, límite de 24, unión determinista y tamaño máximo.
- Motor con prioridad y reserva de tramo, incluida cadencia excluyente, cero repeticiones, misma semilla con mismo resultado y comportamiento idéntico sin prioridad.
- Firma sin cambios cuando no hay propuesta.
- El resumen no contiene ningún dato fisiológico, nombre de ruta, coordenada ni canción.
- El almacenamiento temporal rechaza propuestas corruptas.

**Sin TDD:**

- Tarjeta a 360 px y en escritorio, teclado, foco y anuncios para lector de pantalla.
- Registro y retirada de herramientas con un `modelContext` simulado.
- Prueba manual de copiar y pegar con un asistente conectado a Spotify y con otro sin conexión.
- Prueba manual en Chrome con la opción de pruebas de WebMCP activada.
- Prueba manual en ChatGPT de escritorio, que necesita la cuenta de Elena. Sin ella, esa compatibilidad se entrega como no comprobada.

Antes de subir pasan `revisor` y `seguridad`, uno detrás de otro. El segundo es necesario porque entra texto externo y se exponen funciones a agentes.

## 13. Decisiones cerradas con la aprobación

Elena aprobó el diseño con estas opciones por defecto.

1. **Exclusiones como «nada de reguetón».** El motor no sabe excluir géneros o artistas, solo priorizar. Por defecto quedan fuera de esta versión. La IA no propondrá esas canciones, pero podrían aparecer al completar la lista. La tarjeta lo avisará.
2. **Registro en la prueba de Chrome.** Activaría las herramientas para visitantes de Chrome, pero no hay confirmación de que Gemini o Claude las usen allí. Por defecto no se registra. No afecta a copiar y pegar. La documentación de ChatGPT no menciona que haga falta, aunque queda por comprobar en la prueba manual.
3. **Artículo en Ayuda.** Por defecto no se añade, porque la tarjeta se explica sola.
4. **Canciones antes que artistas.** Decisión de Elena tras probar la función. Con la misma prioridad, un artista con muchas canciones llenaba la lista y dejaba fuera las pedidas expresamente.

## 14. A criterio de quien lo construya

Nombres internos, reparto de archivos dentro de cada carpeta, redacción exacta de las descripciones para agentes dentro de los límites y maquetación de la tarjeta según `DESIGN.md`.
