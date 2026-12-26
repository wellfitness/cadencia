import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_PREFERENCES } from '@core/matching';
import { loadWizardState, saveWizardState, type WizardState } from './wizardStorage';

const KEY = 'vatios:wizardState:v2';
const base: WizardState = {
  currentStep: 3,
  completedSteps: [0, 1, 2],
  routeSegments: null,
  routeMeta: null,
  matchedList: null,
  musicPreferences: EMPTY_PREFERENCES,
};
const aiProposal = {
  proposal: { genres: [], songs: [{ title: 'Jump', artist: 'Van Halen' }], artists: [] },
  sectionsKey: 'k',
};

describe('wizardStorage: propuesta del asistente', () => {
  beforeEach(() => sessionStorage.clear());

  it('se guarda y se recupera', () => {
    saveWizardState({ ...base, aiProposal });
    expect(loadWizardState()?.aiProposal).toEqual(aiProposal);
  });

  it('acepta estados anteriores sin propuesta', () => {
    saveWizardState(base);
    expect(loadWizardState()).toEqual(base);
  });

  it('una propuesta dañada se descarta sin perder el resto del progreso', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ ...base, aiProposal: { proposal: 3 } }));
    expect(loadWizardState()).toEqual(base);
  });
});

describe('wizardStorage: fromCardisea', () => {
  beforeEach(() => sessionStorage.clear());

  it('guarda y recupera fromCardisea cuando es booleano', () => {
    saveWizardState({ ...base, fromCardisea: true });
    expect(loadWizardState()?.fromCardisea).toBe(true);
  });

  it('rechaza fromCardisea si no es booleano', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ ...base, fromCardisea: 'si' }));
    expect(loadWizardState()).toBeNull();
  });
});
