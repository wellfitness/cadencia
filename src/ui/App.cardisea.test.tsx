import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EMPTY_USER_INPUTS } from '@core/user';
import { updateSection } from '@ui/state/cadenciaStore';
import { App } from './App';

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

describe('App: entrada desde Cardisea', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('con datos entra directo en Música, elige mine y limpia el hash', () => {
    updateSection('userInputs', { ...EMPTY_USER_INPUTS, maxHeartRate: 170 });
    window.history.replaceState(null, '', '/' + VALID);

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Tu música' })).toBeTruthy();
    const mineRadio = screen.getByRole<HTMLInputElement>('radio', { name: /Solo mis CSV/i });
    expect(mineRadio.checked).toBe(true);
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

    const nextButtons = screen.getAllByRole('button', { name: 'Plan' });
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
});
