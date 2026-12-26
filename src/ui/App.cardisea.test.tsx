import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createUploadedCsv } from '@core/csvs/uploadedCsvs';
import { EMPTY_PREFERENCES } from '@core/matching';
import { buildSessionRoute } from '@core/segmentation';
import { readCardiseaHash } from '@core/sessionFormats';
import { EMPTY_USER_INPUTS, validateUserInputs } from '@core/user';
import { updateSection } from '@ui/state/cadenciaStore';
import { saveWizardState } from '@ui/state/wizardStorage';
import { App } from './App';
import { CatalogEditorPage } from './pages/CatalogEditorPage';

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

const INVALID_ALERT_TEXT =
  'No hemos podido leer la sesión que venía de Cardisea. Vuelve al juego y pulsa otra vez "Crear lista de música".';

const CSV_HEADER =
  'Track URI,Track Name,Album Name,Artist Name(s),Release Date,Duration (ms),Popularity,Explicit,Added By,Added At,Genres,Record Label,Danceability,Energy,Key,Loudness,Mode,Speechiness,Acousticness,Instrumentalness,Liveness,Valence,Tempo,Time Signature';

const TWO_TRACKS_CSV = [
  CSV_HEADER,
  'spotify:track:cardisea1,"Fuego Inventado","Album Uno","Banda Ficticia",2024-01-01,240000,60,false,user,2026-01-01T00:00:00Z,"rock","Label",0.6,0.85,5,-5,1,0.05,0.1,0.001,0.1,0.6,105,4',
  'spotify:track:cardisea2,"Brisa Inventada","Album Dos","Duo Ficticio",2024-01-01,240000,55,false,user,2026-01-01T00:00:00Z,"pop","Label",0.6,0.55,2,-7,1,0.04,0.2,0.001,0.1,0.5,82,4',
].join('\n');

describe('App: entrada desde Cardisea', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('con datos entra directo en Música, sin radios de fuente y limpia el hash', () => {
    updateSection('userInputs', { ...EMPTY_USER_INPUTS, maxHeartRate: 170 });
    window.history.replaceState(null, '', '/' + VALID);

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Tu música' })).toBeTruthy();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(window.location.hash).toBe('');
  });

  it('con datos y sport run guardado también entra en Música', () => {
    updateSection('userInputs', { ...EMPTY_USER_INPUTS, sport: 'run', maxHeartRate: 170 });
    window.history.replaceState(null, '', '/' + VALID);

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Tu música' })).toBeTruthy();
    expect(window.location.hash).toBe('');
  });

  it('sin datos pide Datos y al avanzar salta directo a Música', () => {
    window.history.replaceState(null, '', '/' + VALID);

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Tus datos' })).toBeTruthy();

    const maxHrInput = screen.getByLabelText(/FC máxima/i);
    fireEvent.change(maxHrInput, { target: { value: '170' } });

    const nextButtons = screen.getAllByRole('button', { name: 'Música' });
    fireEvent.click(nextButtons[0]!);

    expect(screen.getByRole('heading', { name: 'Tu música' })).toBeTruthy();
  });

  it('al desmontar y volver a montar sigue en Música desde sessionStorage', () => {
    updateSection('userInputs', { ...EMPTY_USER_INPUTS, maxHeartRate: 170 });
    window.history.replaceState(null, '', '/' + VALID);

    const { unmount } = render(<App />);
    expect(screen.getByRole('heading', { name: 'Tu música' })).toBeTruthy();

    unmount();
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Tu música' })).toBeTruthy();
  });

  it('con hash estropeado abre la portada, muestra alerta y limpia el hash', () => {
    window.history.replaceState(null, '', '/#cardisea=aG9sYQ');

    render(<App />);

    expect(
      screen.getAllByRole('button', { name: /Crear mi sesión en Cadencia/i }).length,
    ).toBeGreaterThan(0);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(INVALID_ALERT_TEXT);
    expect(window.location.hash).toBe('');
  });

  it('sin hash abre la portada como siempre', () => {
    render(<App />);

    expect(
      screen.getAllByRole('button', { name: /Crear mi sesión en Cadencia/i }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('desde Cardisea oculta la biblioteca predefinida, enseña Exportify y bloquea avanzar sin listas', () => {
    updateSection('userInputs', { ...EMPTY_USER_INPUTS, maxHeartRate: 170 });
    window.history.replaceState(null, '', '/' + VALID);

    render(<App />);

    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByText(/Combinar ambas/i)).toBeNull();
    expect(screen.queryByText(/Solo predefinida/i)).toBeNull();
    expect(screen.queryByText(/Editar mi catálogo/i)).toBeNull();
    expect(screen.queryByText(/biblioteca predefinida/i)).toBeNull();

    expect(
      screen.getByText('Sesión de Cardisea. Aquí solo usamos tus propias listas de Spotify.'),
    ).toBeTruthy();
    expect(screen.getByText('¿Cómo traer tu música de Spotify?')).toBeTruthy();
    expect(
      screen.getByText(
        'Arrastra el CSV al recuadro, o pulsa para seleccionarlo. Cadencia lee BPM, energía y géneros para encajar cada canción con su zona.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Mueve aquí tus listas de música/i)).toBeTruthy();
    expect(screen.getByText(/Sube al menos una lista para seguir\./i)).toBeTruthy();
    expect(
      screen.getByText('Sin canciones todavía. Sube una de tus listas y aparecerán aquí.'),
    ).toBeTruthy();

    const nextButtons = screen.getAllByRole<HTMLButtonElement>('button', {
      name: '¡A pedalear!',
    });
    expect(nextButtons.length).toBeGreaterThan(0);
    for (const btn of nextButtons) {
      expect(btn.disabled).toBe(true);
    }
  });

  it('desde Cardisea con una lista subida usa solo sus canciones y deja avanzar', () => {
    updateSection('userInputs', { ...EMPTY_USER_INPUTS, maxHeartRate: 170 });
    createUploadedCsv({ csvText: TWO_TRACKS_CSV, name: 'mis-canciones.csv' });
    window.history.replaceState(null, '', '/' + VALID);

    render(<App />);

    expect(screen.queryByText(/biblioteca predefinida/i)).toBeNull();
    const listHeading = screen.getByRole('heading', { name: 'Tu lista' });
    const listCard = listHeading.closest('section') ?? listHeading.parentElement?.parentElement;
    const listItems = listCard?.querySelectorAll('li') ?? [];
    expect(listItems.length).toBeGreaterThan(0);
    for (const li of Array.from(listItems)) {
      const text = li.textContent ?? '';
      expect(text.includes('Fuego Inventado') || text.includes('Brisa Inventada')).toBe(true);
    }

    const nextButtons = screen.getAllByRole<HTMLButtonElement>('button', {
      name: '¡A pedalear!',
    });
    expect(nextButtons[0]?.disabled).toBe(false);
    fireEvent.click(nextButtons[0]!);
    expect(screen.getByRole('heading', { name: 'Tu lista', level: 2 })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Crear en Spotify' })).toBeTruthy();
  });

  it('desde Cardisea el editor de catálogo no enseña el catálogo nativo', () => {
    updateSection('userInputs', { ...EMPTY_USER_INPUTS, maxHeartRate: 170 });
    window.history.replaceState(null, '', '/' + VALID);
    const { unmount } = render(<App />);
    unmount();

    // La página se monta directa: en la app se carga bajo demanda y tarda lo que tarde.
    window.history.replaceState(null, '', '/catalogo');
    const { unmount: closeEditor } = render(<CatalogEditorPage onClose={() => undefined} />);
    expect(screen.getByRole('tab', { name: /Mis listas/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('tab', { name: /Catálogo nativo/ })).toBeNull();
    closeEditor();

    // Sin Cardisea la pestaña sigue ahí. Se abre en otra para no pintar miles de canciones.
    sessionStorage.clear();
    window.history.replaceState(null, '', '/catalogo?tab=mine');
    render(<CatalogEditorPage onClose={() => undefined} />);
    expect(screen.getByRole('tab', { name: /Catálogo nativo/ })).toBeTruthy();
  });

  it('entrando sin enlace siguen los tres radios, Editar mi catálogo y el paso 3 de Exportify', () => {
    const inputs = { ...EMPTY_USER_INPUTS, maxHeartRate: 170 };
    updateSection('userInputs', inputs);
    const parsed = readCardiseaHash(VALID);
    if (parsed.status !== 'ok') throw new Error(parsed.status);
    const check = validateUserInputs(inputs, new Date().getFullYear(), 'session');
    if (!check.ok) throw new Error('invalid inputs');
    const route = buildSessionRoute(parsed.plan, check.data);
    if (route === null) throw new Error('null route');

    saveWizardState({
      currentStep: 3,
      completedSteps: [0, 1, 2],
      routeSegments: route.segments,
      routeMeta: route.meta,
      matchedList: null,
      musicPreferences: EMPTY_PREFERENCES,
      sourceType: 'session',
      sessionPlan: parsed.plan,
    });

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Tu música' })).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByText('Combinar ambas')).toBeTruthy();
    expect(screen.getByText('Solo predefinida')).toBeTruthy();
    expect(screen.getByText('Solo mis CSV')).toBeTruthy();
    expect(screen.getByText('Editar mi catálogo')).toBeTruthy();
    expect(
      screen.getByText(
        'Elige «Solo mis CSV» o «Combinar ambas» y arrastra el CSV al recuadro, o pulsa para seleccionarlo. Cadencia lee BPM, energía y géneros para encajar cada canción con su zona.',
      ),
    ).toBeTruthy();
  });
});
