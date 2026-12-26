import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUploadedCsv, deleteUploadedCsv, listUploadedCsvs } from '@core/csvs/uploadedCsvs';
import type * as Tracks from '@core/tracks';
import { EMPTY_USER_INPUTS, validateUserInputs } from '@core/user';
import type * as Spotify from '@integrations/spotify';
import { saveTokens } from '@integrations/spotify';
import { setStoredClientId } from '@integrations/spotify/clientId';
import { App } from '@ui/App';
import { updateSection } from '@ui/state/cadenciaStore';
import { loadWizardState, saveWizardState } from '@ui/state/wizardStorage';
import { ResultStep } from './ResultStep';

// Estas pruebas montan la app entera y, con el equipo ocupado, pasan de los 5 s por defecto.
const SLOW_MS = 20_000;
const NATIVE_NAME = 'Canción de la Biblioteca';

// Una sola canción nativa reconocible: si aparece, la biblioteca se ha colado.
vi.mock('@core/tracks', async (importOriginal) => ({
  ...(await importOriginal<typeof Tracks>()),
  loadNativeTracks: () => [
    {
      uri: 'spotify:track:nativa1',
      name: 'Canción de la Biblioteca',
      album: 'Album',
      artists: ['Banda Nativa'],
      genres: ['rock'],
      tempoBpm: 100,
      energy: 0.7,
      valence: 0.6,
      danceability: 0.6,
      durationMs: 240000,
      source: 'nativa',
    },
  ],
}));

vi.mock('@integrations/spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof Spotify>()),
  createPlaylistWithTracks: () =>
    Promise.resolve({
      id: 'lista1',
      name: 'Lista de prueba',
      externalUrl: 'https://open.spotify.com/playlist/lista1',
      trackCount: 2,
    }),
}));

beforeAll(() => {
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }
});

const VALID =
  '#cardisea=PHdvcmtvdXRfZmlsZT48bmFtZT5OacOxbyB5IHNlcmllczwvbmFtZT48c3BvcnRUeXBlPmJpa2U8L3Nwb3J0VHlwZT48d29ya291dD48V2FybXVwIER1cmF0aW9uPSI2MDAiIFBvd2VyTG93PSIwLjUiIFBvd2VySGlnaD0iMC43NSIvPjxNYXhFZmZvcnQgRHVyYXRpb249IjMwIi8-PFN0ZWFkeVN0YXRlIER1cmF0aW9uPSIyNDAiIFBvd2VyPSIwLjUiLz48L3dvcmtvdXQ-PC93b3Jrb3V0X2ZpbGU-';

const OWN_CSV = [
  'Track URI,Track Name,Album Name,Artist Name(s),Release Date,Duration (ms),Popularity,Explicit,Added By,Added At,Genres,Record Label,Danceability,Energy,Key,Loudness,Mode,Speechiness,Acousticness,Instrumentalness,Liveness,Valence,Tempo,Time Signature',
  'spotify:track:cardisea1,"Fuego Inventado","Album Uno","Banda Ficticia",2024-01-01,240000,60,false,user,2026-01-01T00:00:00Z,"rock","Label",0.6,0.85,5,-5,1,0.05,0.1,0.001,0.1,0.6,105,4',
  'spotify:track:cardisea2,"Brisa Inventada","Album Dos","Duo Ficticio",2024-01-01,240000,55,false,user,2026-01-01T00:00:00Z,"pop","Label",0.6,0.55,2,-7,1,0.04,0.2,0.001,0.1,0.5,82,4',
].join('\n');

const INPUTS = { ...EMPTY_USER_INPUTS, maxHeartRate: 170 };

/** Entra desde Cardisea con dos canciones propias y avanza hasta Resultado. */
function openResult(): ReturnType<typeof render> {
  updateSection('userInputs', INPUTS);
  createUploadedCsv({ csvText: OWN_CSV, name: 'mis-canciones.csv' });
  window.history.replaceState(null, '', '/' + VALID);
  const view = render(<App />);
  fireEvent.click(screen.getAllByRole('button', { name: '¡A pedalear!' })[0]!);
  expect(screen.getByRole('heading', { name: 'Crear en Spotify' })).toBeTruthy();
  return view;
}

describe('Resultado con una sesión de Cardisea', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('«Crear otra lista» vuelve al inicio, conserva las listas y sigue en modo Cardisea', async () => {
    setStoredClientId('a'.repeat(32));
    saveTokens({
      accessToken: 'prueba',
      refreshToken: 'prueba',
      expiresAtMs: Date.now() + 3_600_000,
      scope: '',
    });
    openResult();

    fireEvent.click(screen.getAllByRole('button', { name: /Crear lista/ })[0]!);
    fireEvent.click(await screen.findByText('Crear otra lista', undefined, { timeout: SLOW_MS }));

    expect(screen.getByText('¿Qué vas a hacer hoy?')).toBeTruthy();
    expect(listUploadedCsvs()).toHaveLength(1);
    const state = loadWizardState();
    expect(state?.fromCardisea).toBe(true);
    expect(state?.routeSegments).toBeNull();
    expect(state?.matchedList).toBeNull();
  }, SLOW_MS);

  it('otra sesión hecha después en la misma pestaña tampoco ofrece la biblioteca', () => {
    openResult().unmount();
    const state = loadWizardState();
    if (state === null) throw new Error('sin estado guardado');

    // Como queda al llegar a Música con una sesión montada en Cadencia tras «Crear otra lista».
    const rest = { ...state };
    delete rest.matchSignature;
    saveWizardState({ ...rest, currentStep: 3, completedSteps: [0, 1, 2], matchedList: null });
    const { container } = render(<App />);

    expect(screen.getByText('Tu música')).toBeTruthy();
    expect(container.querySelectorAll('input[type="radio"], [role="radio"]')).toHaveLength(0);
    expect(screen.queryByText(NATIVE_NAME)).toBeNull();
    expect(screen.getAllByText(/Fuego Inventado|Brisa Inventada/).length).toBeGreaterThan(0);
  }, SLOW_MS);

  it('si se quedan sin canciones propias, Resultado avisa y no rellena con la biblioteca', () => {
    const { unmount } = openResult();
    unmount();
    for (const csv of listUploadedCsvs()) deleteUploadedCsv(csv.id);

    render(<App />);

    expect(screen.getAllByText('Sin tema disponible para esta zona').length).toBeGreaterThan(0);
    expect(screen.queryByText(NATIVE_NAME)).toBeNull();
  }, SLOW_MS);

  it.each([
    [true, 0],
    [false, 1],
  ])('«Otro tema» sin catálogo activo, con ownTracksOnly %s', (ownTracksOnly, expected) => {
    const { unmount } = openResult();
    const state = loadWizardState();
    unmount();
    const validation = validateUserInputs(INPUTS, new Date().getFullYear(), 'session');
    if (!validation.ok || !state?.routeSegments || !state.routeMeta || !state.matchedList) {
      throw new Error('estado incompleto');
    }

    render(
      <ResultStep
        validation={validation}
        validatedInputs={validation.data}
        routeSegments={state.routeSegments}
        routeMeta={state.routeMeta}
        matched={state.matchedList}
        preferences={state.musicPreferences}
        tracks={[]}
        replacedIndices={new Set()}
        onReplacedIndicesChange={() => undefined}
        playlistName=""
        onPlaylistNameChange={() => undefined}
        onMatchedChange={() => undefined}
        onBack={() => undefined}
        crossZoneMode="discrete"
        sourceType="session"
        ownTracksOnly={ownTracksOnly}
      />,
    );

    fireEvent.click(screen.getAllByLabelText(/Cambiar tema del tramo/)[0]!);
    expect(screen.queryAllByText(NATIVE_NAME)).toHaveLength(expected);
  }, SLOW_MS);
});
