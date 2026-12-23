import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatSessionBrief, type SessionBrief } from '@core/proposal';
import type { AgentTool } from '@integrations/webmcp';
import type { ProposalOutcome } from './useAiProposal';
import { useWebMcpTools } from './useWebMcpTools';

const brief: SessionBrief = {
  sport: 'bike',
  totalMinutes: 30,
  songsNeeded: 8,
  sections: [],
  tempoRanges: [],
};
const applied: ProposalOutcome = {
  status: 'applied',
  proposedCount: 3,
  notFound: [0, 2],
  fittingCount: 1,
};
const songs = [{ title: 'Título secreto', artist: 'Artista secreto' }];

function installModelContext(): Map<string, AgentTool> {
  const tools = new Map<string, AgentTool>();
  const registerTool = vi.fn((tool: AgentTool, { signal }: { signal: AbortSignal }) => {
    tools.set(tool.name, tool);
    signal.addEventListener('abort', () => tools.delete(tool.name));
    return Promise.resolve();
  });
  Object.defineProperty(document, 'modelContext', { value: { registerTool }, configurable: true });
  return tools;
}

function setup(outcome: ProposalOutcome = applied) {
  const onApply = vi.fn(() => outcome);
  return {
    onApply,
    ...renderHook((props) => useWebMcpTools(props), { initialProps: { brief, onApply } }),
  };
}

describe('useWebMcpTools', () => {
  afterEach(() => {
    Reflect.deleteProperty(document, 'modelContext');
  });

  it('ofrece las herramientas solo mientras está montado y no las duplica', () => {
    const tools = installModelContext();
    const { rerender, unmount, onApply } = setup();
    const first = tools.get('propose_music');
    rerender({ brief: { ...brief }, onApply });
    expect([...tools.keys()]).toEqual(['get_session_music_brief', 'propose_music']);
    expect(tools.get('propose_music')).toBe(first);
    unmount();
    expect(tools.size).toBe(0);
  });

  it('el resumen refleja la sesión actual', async () => {
    const tools = installModelContext();
    const { rerender, onApply } = setup();
    const next = { ...brief, totalMinutes: 55 };
    rerender({ brief: next, onApply });
    expect(await tools.get('get_session_music_brief')?.execute({})).toBe(formatSessionBrief(next));
  });

  it('aplica la propuesta y responde con posiciones desde 1, sin repetir textos', async () => {
    const tools = installModelContext();
    const { onApply } = setup();
    const response = await tools.get('propose_music')?.execute({ songs, genres: ['x'] });
    expect(onApply).toHaveBeenCalledWith({ genres: [], songs, artists: [] });
    expect(response).toEqual({
      status: 'applied',
      proposed: 3,
      found: 1,
      notFound: [1, 3],
      fitsTempo: 1,
      ignored: 1,
    });
    expect(JSON.stringify(response)).not.toContain('secreto');
  });

  it('avisa si falta la confirmación de la persona', async () => {
    const tools = installModelContext();
    setup({ ...applied, status: 'needs_confirmation' });
    expect(await tools.get('propose_music')?.execute({ songs })).toMatchObject({
      status: 'needs_confirmation',
    });
  });

  it.each([null, 'hola', {}, { songs: Array.from({ length: 101 }, () => songs[0]) }])(
    'una entrada no válida no aplica nada',
    async (input) => {
      const tools = installModelContext();
      const { onApply } = setup();
      expect(await tools.get('propose_music')?.execute(input)).toMatchObject({ status: 'invalid' });
      expect(onApply).not.toHaveBeenCalled();
    },
  );

  it('respeta los tamaños recomendados', () => {
    const tools = installModelContext();
    setup();
    for (const tool of tools.values()) {
      expect(tool.name.length).toBeLessThanOrEqual(30);
      expect(tool.description.length).toBeLessThanOrEqual(500);
      const descriptions = JSON.stringify(tool.inputSchema).matchAll(/"description":"([^"]*)"/g);
      for (const [, text] of descriptions) expect(text?.length).toBeLessThanOrEqual(150);
    }
  });

  it.each([
    ['sin soporte', undefined],
    ['con otra forma', {}],
    ['con registro rechazado', { registerTool: () => Promise.reject(new Error('no')) }],
    [
      'con registro que lanza',
      {
        registerTool: () => {
          throw new Error('no');
        },
      },
    ],
  ])('%s no pasa nada', async (_, value) => {
    if (value !== undefined) {
      Object.defineProperty(document, 'modelContext', { value, configurable: true });
    }
    const { unmount } = setup();
    await Promise.resolve();
    expect(() => unmount()).not.toThrow();
  });
});
