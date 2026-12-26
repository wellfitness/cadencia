import { cleanup, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Tracks from '@core/tracks';
import { EMPTY_PREFERENCES } from '@core/matching';
import { saveWizardState } from '@ui/state/wizardStorage';
import { CatalogEditorPage } from './CatalogEditorPage';

// El catálogo real tiene miles de canciones y aquí solo importan las pestañas.
vi.mock('@core/tracks', async (importOriginal) => ({
  ...(await importOriginal<typeof Tracks>()),
  loadNativeTracks: () => [],
}));

function openEditor(fromCardisea: boolean): void {
  saveWizardState({
    currentStep: 3,
    completedSteps: [0, 1, 2],
    routeSegments: null,
    routeMeta: null,
    matchedList: null,
    musicPreferences: EMPTY_PREFERENCES,
    ...(fromCardisea ? { fromCardisea: true } : {}),
  });
  render(<CatalogEditorPage onClose={() => undefined} />);
}

describe('CatalogEditorPage con una sesión de Cardisea', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/catalogo');
  });

  it('abre en Mis listas y no enseña el catálogo nativo', () => {
    openEditor(true);
    expect(screen.queryByRole('tab', { name: /Catálogo nativo/ })).toBeNull();
    expect(screen.getByRole('tab', { name: /Mis listas/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('sin Cardisea abre en el catálogo nativo, como siempre', () => {
    openEditor(false);
    expect(screen.getByRole('tab', { name: /Catálogo nativo/ }).getAttribute('aria-selected')).toBe('true');
  });
});
