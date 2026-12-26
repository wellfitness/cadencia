import { useEffect, useMemo, useState } from 'react';
import {
  getAlternativesForSegment,
  moveTrackToSegment,
  replaceTrackInSegment,
  summarizeRepetitions,
  type CrossZoneMode,
  type MatchPreferences,
  type MatchedSegment,
} from '@core/matching';
import {
  buildPlaylistDescription,
  buildPlaylistName,
  extractUris,
} from '@core/playlist';
import { createPlaylistHistoryEntry } from '@core/playlist/history';
import type { ClassifiedSegment, RouteMeta } from '@core/segmentation';
import { exportZwo, gpxToEditableSessionPlan, sanitizeFilename } from '@core/sessionFormats';
import { loadNativeTracks, type Track } from '@core/tracks';
import type { ValidatedUserInputs, ValidationResult } from '@core/user';
import {
  beginSpotifyAuthorization,
  clearAuthFlow,
  clearTokens,
  createPlaylistWithTracks,
  exchangeCodeForTokens,
  getRedirectUri,
  loadAuthFlow,
  loadTokens,
  refreshAccessToken,
  getSpotifyClientId,
  saveTokens,
  tokensAreFresh,
  SpotifyAuthorizationError,
  type CreatedPlaylist,
} from '@integrations/spotify';
import { BestEffortBanner } from '@ui/components/BestEffortBanner';
import { ByocTutorialDialog } from '@ui/components/ByocTutorialDialog';
import { SpotifyAccessDeniedDialog } from '@ui/components/SpotifyAccessDeniedDialog';
import { SpotifyAttribution } from '@ui/components/SpotifyAttribution';
import { SpotifyErrorReporter } from '@ui/components/SpotifyErrorReporter';
import { Button } from '@ui/components/Button';
import { Card } from '@ui/components/Card';
import { ConfirmDialog } from '@ui/components/ConfirmDialog';
import { Input } from '@ui/components/Input';
import { MaterialIcon } from '@ui/components/MaterialIcon';
import { PlaylistTrackRow } from '@ui/components/PlaylistTrackRow';
import { WizardStep } from '@ui/components/WizardStep';
import { WizardStepFooter } from '@ui/components/WizardStepFooter';
import { WizardStepHeading } from '@ui/components/WizardStepHeading';
import { addDismissedUri } from '@core/csvs/dismissed';
import { navigateInApp } from '@ui/utils/navigation';

export interface ResultStepProps {
  validation: ValidationResult;
  validatedInputs: ValidatedUserInputs;
  routeSegments: readonly ClassifiedSegment[];
  routeMeta: RouteMeta;
  matched: readonly MatchedSegment[];
  preferences: MatchPreferences;
  /**
   * Catalogo activo del paso Musica (predefinido, propio o ambos). Si es
   * null o ausente cae al subset de nativos. Necesario para que el dropdown
   * de "Otro tema" busque alternativas en el mismo pool con el que se generó
   * el matching original.
   */
  tracks?: readonly Track[] | null;
  /** Indices reemplazados manualmente. Controlled desde App para sobrevivir remountajes. */
  replacedIndices: ReadonlySet<number>;
  onReplacedIndicesChange: (next: ReadonlySet<number>) => void;
  /** Nombre de la playlist tecleado por el usuario. Controlled desde App. */
  playlistName: string;
  onPlaylistNameChange: (next: string) => void;
  /** Callback al cambiar matched (App.tsx persiste y propaga). */
  onMatchedChange: (matched: MatchedSegment[]) => void;
  onBack: () => void;
  /** Si la ruta vino de una sesion indoor, callback para abrir el modo TV. */
  onEnterTVMode?: () => void;
  /**
   * Callback para volver al primer paso del wizard ("crear otra playlist").
   * Solo se ofrece desde el DonePanel; opcional para no romper compatibilidad.
   */
  onResetWizard?: () => void;
  /** Vuelve al paso «Datos» para que el usuario ajuste sus inputs fisiologicos. */
  onGoToDataStep?: () => void;
  /** Vuelve al paso «Música» para subir mas listas o ajustar preferencias. */
  onGoToMusicStep?: () => void;
  /**
   * Genera una nueva semilla aleatoria → recalcula la playlist con la misma
   * ruta/sesión y catálogo pero con elecciones de tracks distintas (entre
   * los top-K de cada slot). Pensado para variedad en sesiones recurrentes.
   */
  onRegenerateSeed?: () => void;
  /** Modo de matching: overlap (GPX, default) o discrete (sesion indoor). */
  crossZoneMode?: CrossZoneMode;
  /**
   * Origen de la ruta: 'gpx' (outdoor) o 'session' (indoor).
   *
   * En modo 'gpx' habilitamos el botón "Descargar .zwo" que serializa los
   * segmentos clasificados como workout estructurado para Zwift, TrainerRoad,
   * Wahoo SYSTM, etc. En modo 'session' el botón ya existe en SessionBuilder
   * y no se duplica aquí.
   */
  sourceType: 'gpx' | 'session';
  /** True cuando la sesión llega desde Cardisea: nunca cae al catálogo nativo. */
  ownTracksOnly?: boolean;
}

type Phase = 'idle' | 'authorizing' | 'exchanging' | 'creating' | 'done' | 'error';

export function ResultStep({
  validation,
  validatedInputs,
  routeSegments,
  routeMeta,
  matched,
  preferences,
  tracks: providedTracks,
  replacedIndices,
  onReplacedIndicesChange,
  playlistName,
  onPlaylistNameChange,
  onMatchedChange,
  onBack,
  onEnterTVMode,
  onResetWizard,
  onGoToDataStep,
  onGoToMusicStep,
  onRegenerateSeed,
  crossZoneMode = 'overlap',
  sourceType,
  ownTracksOnly = false,
}: ResultStepProps): JSX.Element {
  void validation;
  void validatedInputs;
  // BYOC puro: si no hay Client ID configurado, dejamos que el wizard
  // funcione igual y solo bloqueamos al pulsar "Crear playlist" abriendo
  // el modal BYOC para que el usuario configure el suyo.
  const clientId = getSpotifyClientId();
  // Catalogo activo: el que viene del paso Musica (incluye uploads del
  // usuario). Si no hay (refresh de pestaña, callback OAuth), fallback a
  // los CSVs nativos para no quedarnos sin pool, salvo en sesiones de
  // Cardisea (`ownTracksOnly`), que nunca usan la biblioteca integrada.
  const tracks = useMemo(
    () =>
      ownTracksOnly
        ? (providedTracks ?? [])
        : providedTracks && providedTracks.length > 0
          ? providedTracks
          : loadNativeTracks(),
    [ownTracksOnly, providedTracks],
  );

  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [accessDeniedOpen, setAccessDeniedOpen] = useState<boolean>(false);
  const [byocOpen, setByocOpen] = useState<boolean>(false);
  const [created, setCreated] = useState<CreatedPlaylist | null>(null);
  const [hasSpotifySession, setHasSpotifySession] = useState<boolean>(() => loadTokens() !== null);

  // Si el usuario aun no ha tecleado un nombre custom para la playlist,
  // sugerimos uno basado en la ruta y la fecha actual. Esto solo se aplica
  // cuando el playlistName de App esta vacio (primer mount despues de
  // procesar la ruta) — si el usuario edito y borro a propio, lo respetamos.
  const effectivePlaylistName =
    playlistName.length > 0 ? playlistName : buildPlaylistName(routeMeta.name, new Date());

  // Alternativas validas por fila (excluye URIs ya en la playlist). Se
  // recalculan al cambiar la lista o las preferencias para que el dropdown
  // refleje en tiempo real las opciones disponibles.
  const alternativesByIndex = useMemo(
    () =>
      matched.map((_, i) =>
        getAlternativesForSegment(matched, i, tracks, preferences),
      ),
    [matched, tracks, preferences],
  );

  // Detecta `?code=...&state=...` en URL al volver del callback web.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    if (code === null || state === null || clientId === null) return;
    // Limpia los params del URL bar ANTES de intentar el intercambio: si
    // completeAuth falla (token consumido, red caída, etc.) no queremos que un
    // futuro mount vuelva a reintentar con un `code` ya gastado.
    window.history.replaceState({}, '', window.location.pathname);
    setPhase('exchanging');
    void completeAuth(clientId, code, state)
      .then(() => {
        setPhase('idle');
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Error inesperado al autorizar');
        setPhase('error');
      });
  }, [clientId]);

  // Estado del modal de descarte global. Cuando hay un target, mostramos
  // ConfirmDialog. Tras confirmar: persistimos la URI en cadenciaStore
  // (sincronizado con Drive) y sustituimos el slot afectado en la playlist
  // actual con `replaceTrackInSegment` para no dejar huecos visibles.
  const [dismissTarget, setDismissTarget] = useState<{
    uri: string;
    name: string;
  } | null>(null);
  // Contador local de descartes en esta sesion del wizard. Util para el
  // toast informativo "Has descartado N · Ver descartes en Mis preferencias".
  const [sessionDismissCount, setSessionDismissCount] = useState<number>(0);
  // Aviso transitorio tras mover una cancion de posicion: la cascada (el tramo
  // origen se rellena con otra) es visible para el usuario, no silenciosa.
  const [moveNotice, setMoveNotice] = useState<string | null>(null);
  useEffect(() => {
    if (moveNotice === null) return;
    const handle = window.setTimeout(() => setMoveNotice(null), 5000);
    return () => {
      window.clearTimeout(handle);
    };
  }, [moveNotice]);

  const handleReplaceWith = (index: number, uri: string): void => {
    // ¿La cancion elegida ya esta en OTRO tramo? Entonces el usuario la esta
    // MOVIENDO aqui (mover + rellenar el/los hueco(s)). Si esta libre,
    // sustitucion normal. El propio track del tramo nunca llega aqui (se excluye
    // del dropdown).
    const isUsedElsewhere = matched.some((m, j) => j !== index && m.track?.uri === uri);
    if (isUsedElsewhere) {
      const result = moveTrackToSegment(matched, index, uri, tracks, preferences);
      if (!result.moved) return;
      onMatchedChange(result.matched);
      const next = new Set(replacedIndices);
      result.changedIndices.forEach((ci) => next.add(ci));
      onReplacedIndicesChange(next);
      // Aviso de la cascada usando changedIndices como unica fuente de verdad:
      // todos menos el target son huecos rellenados (>1 si la cancion estaba
      // repetida en varios tramos).
      const movedName = matched.find((m) => m.track?.uri === uri)?.track?.name ?? 'la canción';
      const filledIndices = result.changedIndices.filter((ci) => ci !== index);
      if (filledIndices.length === 1) {
        const si = filledIndices[0]!;
        const filledName = result.matched[si]?.track?.name;
        setMoveNotice(
          filledName !== undefined
            ? `Movida «${movedName}» aquí · el tramo ${si + 1} ahora suena «${filledName}»`
            : `Movida «${movedName}» aquí · el tramo ${si + 1} se quedó sin tema (sube más listas)`,
        );
      } else {
        setMoveNotice(
          `Movida «${movedName}» aquí · se rellenaron ${filledIndices.length} tramos que la repetían`,
        );
      }
      return;
    }
    const result = replaceTrackInSegment(matched, index, tracks, preferences, uri);
    if (!result.replaced) return;
    onMatchedChange(result.matched);
    const next = new Set(replacedIndices);
    next.add(index);
    onReplacedIndicesChange(next);
  };

  const handleRequestDismiss = (uri: string, name: string): void => {
    setDismissTarget({ uri, name });
  };

  const handleConfirmDismiss = (): void => {
    if (!dismissTarget) return;
    const { uri } = dismissTarget;
    addDismissedUri(uri);

    // Sustituir el slot afectado (y todos los slots que repitan el mismo URI
    // en modo overlap). Tras dismiss, el track ya NO esta en livePool
    // (filtrado en App.tsx), pero matched es el state previo: hay que llamar
    // replaceTrackInSegment slot-a-slot para que el motor escoja una
    // alternativa libre.
    let working: readonly MatchedSegment[] = matched;
    const newReplacedIndices = new Set(replacedIndices);
    const indices: number[] = [];
    matched.forEach((m, i) => {
      if (m.track && m.track.uri === uri) indices.push(i);
    });
    for (const idx of indices) {
      const result = replaceTrackInSegment(working, idx, tracks, preferences, uri);
      if (result.replaced) {
        working = result.matched;
        newReplacedIndices.add(idx);
      }
    }
    onMatchedChange([...working]);
    onReplacedIndicesChange(newReplacedIndices);
    setSessionDismissCount((n) => n + indices.length);
    setDismissTarget(null);
  };

  const handleCancelDismiss = (): void => {
    setDismissTarget(null);
  };

  const handleCreatePlaylist = async (overrideClientId?: string): Promise<void> => {
    setError(null);
    // Resolucion del Client ID activo: si el caller pasa un override (caso
    // tipico: el modal BYOC acaba de guardar uno y reintenta), lo usamos sin
    // depender del closure (que tendria el null del render previo).
    const effectiveClientId = overrideClientId ?? clientId;
    if (effectiveClientId === null) {
      // BYOC puro: no hay Client ID custom guardado. No arrancamos OAuth —
      // abrimos el modal BYOC para que el usuario configure el suyo. Cuando
      // guarde, su onSaved nos llamara de vuelta con el override y
      // reintentaremos automaticamente.
      setByocOpen(true);
      return;
    }
    let tokens = loadTokens();
    if (!tokens) {
      // Sin sesion: arrancamos el login (full-page redirect). Misma funcion que
      // usa MusicStep para la conexion anticipada, asi el comportamiento del
      // OAuth es identico se dispare donde se dispare.
      setPhase('authorizing');
      await beginSpotifyAuthorization(effectiveClientId);
      return;
    }
    if (!tokensAreFresh(tokens)) {
      try {
        tokens = await refreshAccessToken({
          clientId: effectiveClientId,
          refreshToken: tokens.refreshToken,
        });
        saveTokens(tokens);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No pudimos refrescar tu sesión de Spotify');
        setPhase('error');
        return;
      }
    }
    setPhase('creating');
    try {
      const uris = extractUris(matched);
      const description = buildPlaylistDescription(routeMeta);
      // Nombre final, calculado UNA vez: el tecleado por el usuario o el
      // generado por defecto. Se reutiliza para Spotify y para el historial,
      // evitando que dos `new Date()` distintos produzcan nombres divergentes.
      const finalName =
        effectivePlaylistName.trim() || buildPlaylistName(routeMeta.name, new Date());
      const playlist = await createPlaylistWithTracks({
        accessToken: tokens.accessToken,
        name: finalName,
        description,
        uris,
      });
      setCreated(playlist);
      setPhase('done');
      // Snapshot al historial: solo tras exito de la API. Captura los gustos
      // REALES del usuario (lo que llevo a Spotify), incluyendo sus
      // sustituciones manuales con "Otro tema".
      try {
        const sportFromSegments = matched[0]?.sport;
        if (sportFromSegments) {
          createPlaylistHistoryEntry({
            sport: sportFromSegments,
            mode: sourceType,
            matched,
            replacedIndices,
            seed: preferences.seed ?? null,
            spotifyPlaylistId: playlist.id,
            name: finalName,
          });
        }
      } catch (historyErr) {
        // Falta de espacio en localStorage o cualquier otro fallo NO debe
        // romper el flujo principal: la playlist YA esta en Spotify y eso
        // es lo importante. El historial es secundario. Logueamos con tag
        // para que aparezca en DevTools si el usuario manda captura.
        if (typeof console !== 'undefined') {
          console.warn('[Cadencia historial]', historyErr);
        }
      }
    } catch (err) {
      // 403 Forbidden = caso "tu cuenta no esta en la lista de testers" tipico
      // del Development Mode. La diferencia con un error normal es que el
      // remedio es accionable (apuntarse al formulario), asi que abrimos el
      // modal especifico en vez del banner generico.
      if (err instanceof SpotifyAuthorizationError) {
        setAccessDeniedOpen(true);
        setPhase('idle');
        return;
      }
      // Resto de errores: mostramos el detalle completo (status + endpoint +
      // mensaje del servidor) para que el usuario pueda mandar captura util.
      setError(err instanceof Error ? err.message : 'Error inesperado al crear la lista');
      setPhase('error');
    }
  };

  const handleSpotifyLogout = (): void => {
    clearTokens();
    clearAuthFlow();
    setHasSpotifySession(false);
    setError(null);
    setPhase('idle');
  };

  // Descarga la ruta GPX como workout .zwo (Zwift, TrainerRoad, Wahoo SYSTM,
  // MyWhoosh, TrainingPeaks Virtual). Solo se ofrece en modo gpx — en modo
  // session el botón ya vive en el SessionBuilder.
  const handleDownloadZwo = (): void => {
    if (sourceType !== 'gpx' || routeSegments.length === 0) return;
    const baseName = routeMeta.name.trim().length > 0 ? routeMeta.name : 'cadencia-ruta';
    const plan = gpxToEditableSessionPlan(routeSegments, baseName);
    const xml = exportZwo(plan);
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeFilename(baseName) + '.zwo';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const totalMinutes = Math.round(routeMeta.totalDurationSec / 60);
  const validUriCount = matched.filter((m) => m.track !== null).length;
  const replacedCount = replacedIndices.size;
  // Conteos derivados del mismo helper que usa MusicStep -> el aviso previo y
  // este coinciden exactamente. `repeatedDistinct` (canciones distintas) es la
  // cifra honesta para el copy; `repeatedSlots` (apariciones de mas) solo
  // gobierna si se muestra el banner.
  const {
    repeatedSlots,
    repeatedDistinct,
    bestEffortSlots,
    insufficientSlots,
  } = summarizeRepetitions(matched);

  if (phase === 'done' && created !== null) {
    return (
      <DonePanel
        playlist={created}
        matched={matched}
        {...(onEnterTVMode !== undefined ? { onEnterTVMode } : {})}
        {...(onResetWizard !== undefined ? { onResetWizard } : {})}
      />
    );
  }

  return (
    <WizardStep maxWidth="max-w-3xl">
      <WizardStepHeading
        title="Tu lista"
        subtitle="Revisa la lista, ajusta lo que quieras y créala en tu cuenta de Spotify."
      />
      {repeatedSlots > 0 && (
        <div
          role="status"
          className="rounded-2xl border-2 border-tulipTree-300 bg-tulipTree-50 p-4 md:p-5 flex items-start gap-3"
        >
          <MaterialIcon
            name="lightbulb"
            size="medium"
            className="text-tulipTree-600 flex-shrink-0 mt-0.5"
          />
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-display font-semibold text-gris-900">
              {repeatedDistinct === 1
                ? '1 canción se repite en la lista'
                : `${repeatedDistinct} canciones se repiten en la lista`}
            </h2>
            <p className="text-sm text-gris-700 mt-1">
              No había candidatos únicos suficientes en tu catálogo. Subiendo
              más listas tendrás mejor variedad sin repeticiones.
            </p>
          </div>
        </div>
      )}
      {insufficientSlots > 0 && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-rosa-600 bg-rosa-100/40 p-4 md:p-5 flex items-start gap-3"
        >
          <MaterialIcon
            name="error_outline"
            size="medium"
            className="text-rosa-600 flex-shrink-0 mt-0.5"
          />
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-display font-semibold text-gris-900">
              {insufficientSlots === 1
                ? '1 zona sin canciones disponibles en el catálogo'
                : `${insufficientSlots} zonas sin canciones disponibles`}
            </h2>
            <p className="text-sm text-gris-700 mt-1">
              Tu catálogo no tiene canciones con la cadencia adecuada. Vuelve a
              «Música» y sube más listas para cubrir esas zonas.
            </p>
          </div>
        </div>
      )}
      {bestEffortSlots > 0 && <BestEffortBanner count={bestEffortSlots} />}
      <Card title="Crear en Spotify" titleIcon="playlist_add">
        <div className="space-y-3">
          {clientId === null && (
            <div
              role="note"
              className="flex gap-3 rounded-2xl border-2 border-turquesa-200 bg-turquesa-50 p-4"
            >
              <MaterialIcon name="vpn_key" className="shrink-0 text-turquesa-600" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-gris-800">
                  Primera vez con Spotify
                </p>
                <p className="text-sm text-gris-700">
                  Para que Cadencia pueda crear listas en tu cuenta necesitas un código
                  gratuito de Spotify (Client ID). Te guiamos paso a paso en{' '}
                  <strong>3 minutos</strong> — solo se hace una vez.
                </p>
              </div>
            </div>
          )}
          <Input
            label="Nombre de la lista"
            type="text"
            value={effectivePlaylistName}
            onChange={(e) => onPlaylistNameChange(e.target.value)}
            helper="Aparecerá tal cual en tu Spotify (puedes cambiarlo después)."
          />
          {error !== null && (
            <SpotifyErrorReporter
              message={error}
              headline="Spotify ha rechazado la creación de la lista."
            />
          )}
          {!hasSpotifySession && (
            <p className="text-xs text-gris-500">
              Se creará una lista en tu cuenta de Spotify. Si la quieres privada, márcala
              como tal desde la propia app de Spotify (Spotify exige permiso de listas
              públicas para añadir canciones, aunque solo las usemos para tu ruta).
            </p>
          )}
          {hasSpotifySession && (
            <div className="pt-3 mt-1 border-t border-gris-100 flex items-center justify-between gap-2">
              <span className="text-xs text-gris-700 flex items-center gap-1.5 font-medium">
                <MaterialIcon name="check_circle" size="small" className="text-success" />
                Cuenta de Spotify conectada
              </span>
              <button
                type="button"
                onClick={handleSpotifyLogout}
                className="text-xs text-rosa-600 hover:text-rosa-700 hover:underline font-medium"
              >
                Cerrar sesión y volver a autorizar
              </button>
            </div>
          )}
        </div>
      </Card>

      <Card title="Tu lista" titleIcon="queue_music">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mb-3">
          <p className="text-sm text-gris-600">
            <strong className="text-gris-800 tabular-nums">{validUriCount}</strong> temas para{' '}
            <strong className="text-gris-800 tabular-nums">{totalMinutes} min</strong>
          </p>
          {replacedCount > 0 && (
            <span className="text-xs text-turquesa-700 flex items-center gap-1 shrink-0">
              <MaterialIcon name="edit" size="small" className="text-turquesa-600" />
              {replacedCount} cambio{replacedCount !== 1 ? 's' : ''}
            </span>
          )}
        </div>
        {matched.length === 0 ? (
          <p className="text-sm text-gris-500 italic">Sin temas que mostrar.</p>
        ) : (
          <ul className="space-y-2 md:max-h-[55vh] md:overflow-y-auto md:pr-1">
            {matched.map((m, i) => (
              <li key={`${m.startSec}-${i}`}>
                <PlaylistTrackRow
                  matched={m}
                  index={i + 1}
                  alternatives={alternativesByIndex[i] ?? []}
                  onReplaceWith={(uri) => handleReplaceWith(i, uri)}
                  onDismiss={handleRequestDismiss}
                  replaced={replacedIndices.has(i)}
                  showSlope={crossZoneMode === 'overlap'}
                  {...(onGoToMusicStep !== undefined ? { onGoToMusicStep } : {})}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {(onGoToDataStep !== undefined ||
        onGoToMusicStep !== undefined ||
        onRegenerateSeed !== undefined) && (
        <div className="flex flex-wrap items-center justify-start md:justify-end gap-2">
          {onRegenerateSeed !== undefined && (
            <Button
              variant="accent"
              size="sm"
              iconLeft="casino"
              onClick={onRegenerateSeed}
              title="Genera una lista nueva con la misma ruta y catálogo, eligiendo canciones distintas entre los mejores candidatos de cada tramo."
            >
              Regenerar lista
            </Button>
          )}
          {onGoToDataStep !== undefined && (
            <Button variant="secondary" size="sm" iconLeft="tune" onClick={onGoToDataStep}>
              Ajustar mis datos
            </Button>
          )}
          {onGoToMusicStep !== undefined && (
            <Button
              variant="secondary"
              size="sm"
              iconLeft="library_music"
              onClick={onGoToMusicStep}
            >
              Ajustar música
            </Button>
          )}
        </div>
      )}

      <FooterActions
        onBack={onBack}
        onCreate={() => void handleCreatePlaylist()}
        creating={phase === 'authorizing' || phase === 'exchanging' || phase === 'creating'}
        canCreate={
          validUriCount > 0 && effectivePlaylistName.trim() !== '' && insufficientSlots === 0
        }
        hasSpotifySession={hasSpotifySession}
        {...(onEnterTVMode !== undefined ? { onEnterTVMode } : {})}
        {...(sourceType === 'gpx' &&
        routeSegments.length > 0 &&
        validatedInputs.sport !== 'run'
          ? { onDownloadZwo: handleDownloadZwo }
          : {})}
      />

      <ConfirmDialog
        open={dismissTarget !== null}
        title="Descartar canción"
        icon="block"
        confirmLabel="Descartar"
        confirmVariant="critical"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmDismiss}
        onCancel={handleCancelDismiss}
        message={
          <>
            <p>
              <strong>«{dismissTarget?.name ?? ''}»</strong> no volverá a aparecer en
              ninguna lista que generes con Cadencia.
            </p>
            <p className="mt-2 text-gris-600">
              Puedes recuperarla más tarde desde{' '}
              <strong>Mis preferencias → Editar catálogo → Descartadas</strong>.
            </p>
          </>
        }
      />

      {moveNotice !== null && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-md w-[calc(100%-2rem)] rounded-lg border border-turquesa-300 bg-turquesa-50 px-4 py-2.5 shadow-md flex items-center gap-2"
        >
          <MaterialIcon name="low_priority" size="small" className="text-turquesa-700 shrink-0" />
          <p className="text-xs text-turquesa-900 flex-1 min-w-0">{moveNotice}</p>
        </div>
      )}

      {sessionDismissCount > 0 && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-md w-[calc(100%-2rem)] rounded-lg border border-turquesa-300 bg-turquesa-50 px-4 py-2.5 shadow-md flex items-center gap-2"
        >
          <MaterialIcon name="block" size="small" className="text-turquesa-700 shrink-0" />
          <p className="text-xs text-turquesa-900 flex-1 min-w-0">
            Has descartado {sessionDismissCount}{' '}
            {sessionDismissCount === 1 ? 'canción' : 'canciones'} en esta sesión.
          </p>
          <a
            href="/preferencias"
            onClick={(e) => {
              e.preventDefault();
              navigateInApp('/preferencias');
            }}
            className="text-xs font-semibold text-turquesa-700 hover:underline whitespace-nowrap"
          >
            Mis preferencias
          </a>
        </div>
      )}
      <SpotifyAccessDeniedDialog
        open={accessDeniedOpen}
        onClose={() => setAccessDeniedOpen(false)}
      />
      <ByocTutorialDialog
        open={byocOpen}
        onClose={() => setByocOpen(false)}
        onSaved={(newClientId) => {
          // Reintento automatico tras guardar: el usuario pulso "Crear
          // playlist", se le abrio el modal BYOC, lo rellena, y queremos
          // continuar el flujo OAuth sin que tenga que volver a pulsar.
          // Pasamos el id como override para no depender del closure.
          void handleCreatePlaylist(newClientId);
        }}
      />

      <div className="flex justify-center pt-4">
        <SpotifyAttribution variant="light" />
      </div>
    </WizardStep>
  );
}

async function completeAuth(clientId: string, code: string, state: string): Promise<void> {
  const flow = loadAuthFlow();
  if (!flow || flow.state !== state) {
    throw new Error('La autorización falló (estado CSRF inválido). Vuelve a intentarlo.');
  }
  const tokens = await exchangeCodeForTokens({
    clientId,
    redirectUri: getRedirectUri(),
    code,
    codeVerifier: flow.codeVerifier,
  });
  saveTokens(tokens);
}

interface FooterActionsProps {
  onBack: () => void;
  onCreate: () => void;
  creating: boolean;
  canCreate: boolean;
  hasSpotifySession: boolean;
  /**
   * Solo presente en sesiones indoor. Si esta, renderizamos un segundo boton
   * primario "Abrir Modo TV" en paralelo a "Crear en Spotify". El boton es
   * visualmente igual de prominente — son dos acciones complementarias, no
   * jerarquicas: la usuaria suele hacer ambas.
   */
  onEnterTVMode?: () => void;
  /**
   * Solo presente en modo GPX. Si está, renderizamos un botón secundario
   * "Descargar .zwo" que serializa la ruta como workout estructurado para
   * Zwift / TrainerRoad / Wahoo SYSTM. Acción complementaria a "Crear en
   * Spotify": muchos usuarios querrán ambas (la playlist para fuera y el
   * .zwo para días de mal tiempo en el rodillo).
   */
  onDownloadZwo?: () => void;
}

function FooterActions({
  onBack,
  onCreate,
  creating,
  canCreate,
  hasSpotifySession,
  onEnterTVMode,
  onDownloadZwo,
}: FooterActionsProps): JSX.Element {
  const idleLabel = hasSpotifySession ? 'Crear lista' : 'Crear en Spotify';
  const createLabel = creating ? 'Creando…' : idleLabel;
  const tvAriaLabel = 'Abrir Modo TV (se abrirá en una pestaña nueva)';
  return (
    <WizardStepFooter
      mobile={
        <div className="flex flex-col gap-2 w-full">
          {/* En movil: TV arriba (acción "ahora"), Crear debajo, Atrás al pie. */}
          {onEnterTVMode !== undefined && (
            <Button
              variant="primary"
              iconLeft="cast"
              iconRight="open_in_new"
              onClick={onEnterTVMode}
              fullWidth
              aria-label={tvAriaLabel}
              title={tvAriaLabel}
            >
              Abrir Modo TV
            </Button>
          )}
          <Button
            variant="primary"
            iconRight="open_in_new"
            disabled={!canCreate || creating}
            loading={creating}
            onClick={onCreate}
            fullWidth
          >
            {createLabel}
          </Button>
          {onDownloadZwo !== undefined && (
            <Button
              variant="secondary"
              iconLeft="download"
              onClick={onDownloadZwo}
              fullWidth
              aria-label="Descargar la ruta como sesión .zwo para Zwift, TrainerRoad o similares"
              title="Descargar .zwo (Zwift, TrainerRoad, Wahoo SYSTM…)"
            >
              Descargar .zwo
            </Button>
          )}
          <Button
            variant="secondary"
            iconLeft="arrow_back"
            onClick={onBack}
            fullWidth
            aria-label="Atrás"
            title="Atrás"
          />
        </div>
      }
      desktop={
        <>
          <Button
            variant="secondary"
            iconLeft="arrow_back"
            onClick={onBack}
            aria-label="Atrás"
            title="Atrás"
          />
          {onDownloadZwo !== undefined && (
            <Button
              variant="secondary"
              iconLeft="download"
              onClick={onDownloadZwo}
              aria-label="Descargar la ruta como sesión .zwo para Zwift, TrainerRoad o similares"
              title="Descargar .zwo (Zwift, TrainerRoad, Wahoo SYSTM…)"
            >
              Descargar .zwo
            </Button>
          )}
          {onEnterTVMode !== undefined && (
            <Button
              variant="primary"
              iconLeft="cast"
              iconRight="open_in_new"
              onClick={onEnterTVMode}
              aria-label={tvAriaLabel}
              title={tvAriaLabel}
            >
              Abrir Modo TV
            </Button>
          )}
          <Button
            variant="primary"
            iconRight="open_in_new"
            disabled={!canCreate || creating}
            loading={creating}
            onClick={onCreate}
          >
            {createLabel}
          </Button>
        </>
      }
    />
  );
}

interface DonePanelProps {
  playlist: CreatedPlaylist;
  matched: readonly MatchedSegment[];
  onEnterTVMode?: () => void;
  onResetWizard?: () => void;
}

function DonePanel({
  playlist,
  matched,
  onEnterTVMode,
  onResetWizard,
}: DonePanelProps): JSX.Element {
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'shared'>('idle');
  const previewTracks = matched
    .map((m) => m.track)
    .filter((t): t is NonNullable<typeof t> => t !== null)
    .slice(0, 8);

  const handleShare = (): void => {
    const text = `Escucha mi lista «${playlist.name}» creada con Cadencia: ${playlist.externalUrl}`;
    if (typeof navigator.share === 'function') {
      navigator
        .share({ title: playlist.name, text, url: playlist.externalUrl })
        .then(() => setShareState('shared'))
        .catch(() => {
          void copyShareToClipboard(text).then(() => setShareState('copied'));
        });
      return;
    }
    void copyShareToClipboard(text).then(() => setShareState('copied'));
  };

  const shareLabel =
    shareState === 'copied'
      ? 'Enlace copiado'
      : shareState === 'shared'
        ? 'Compartido'
        : 'Compartir enlace';

  return (
    <div className="mx-auto w-full max-w-2xl px-3 py-6 md:py-12 space-y-4 animate-fade-up">
      <Card variant="tip" title="¡Lista creada en Spotify!" titleIcon="check_circle">
        <p className="text-gris-700 mb-4">
          Tu lista <strong>«{playlist.name}»</strong> con{' '}
          <strong>{playlist.trackCount} temas</strong> está lista en tu cuenta.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={playlist.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 bg-turquesa-600 text-white border-2 border-turquesa-700 hover:bg-turquesa-700 font-semibold rounded-lg px-4 py-2.5 min-h-[44px] md:min-h-[48px] transition-all duration-200 ease-out"
          >
            <MaterialIcon name="open_in_new" size="small" />
            Abrir en Spotify
          </a>
          <Button
            variant="secondary"
            iconLeft={shareState === 'idle' ? 'share' : 'check'}
            onClick={handleShare}
          >
            {shareLabel}
          </Button>
        </div>
      </Card>

      {onEnterTVMode !== undefined && (
        <Card variant="info" title="Sigue tu sesión a pantalla completa" titleIcon="cast">
          <p className="text-gris-700 mb-3">
            Activa el modo sesión para ver el cronómetro y avisos sonoros mientras suena
            la lista en Spotify. Se abrirá en una pestaña nueva.
          </p>
          <Button
            variant="primary"
            iconLeft="cast"
            iconRight="open_in_new"
            onClick={onEnterTVMode}
          >
            Abrir Modo TV
          </Button>
        </Card>
      )}

      {previewTracks.length > 0 && (
        <Card title="Primeros temas de la lista" titleIcon="queue_music">
          <ol className="space-y-1.5">
            {previewTracks.map((t, i) => (
              <li
                key={t.uri}
                className="flex items-center gap-3 px-2 py-1.5 rounded-md odd:bg-gris-50"
              >
                <span className="text-xs font-semibold text-gris-500 tabular-nums w-6 text-right">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gris-800 truncate">{t.name}</p>
                  <p className="text-xs text-gris-500 truncate">{t.artists.join(', ')}</p>
                </div>
                <span className="text-xs text-gris-500 tabular-nums whitespace-nowrap">
                  {Math.round(t.tempoBpm)} BPM
                </span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {onResetWizard !== undefined && (
        <div className="flex justify-center pt-2">
          <Button variant="secondary" iconLeft="refresh" onClick={onResetWizard}>
            Crear otra lista
          </Button>
        </div>
      )}
    </div>
  );
}

async function copyShareToClipboard(text: string): Promise<void> {
  if (typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback silencioso si el navegador rechaza sin gesto reciente.
    }
  }
}

