import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildRequestText, type SessionBrief } from '@core/proposal';
import type { ActiveProposalView } from '@ui/hooks/useAiProposal';
import { AiProposalCard, type AiProposalCardProps } from './AiProposalCard';

const brief: SessionBrief = {
  sport: 'bike',
  totalMinutes: 30,
  songsNeeded: 8,
  sections: [],
  tempoRanges: [],
};
const writeText = vi.fn<(text: string) => Promise<void>>();

const view = (overrides: Partial<ActiveProposalView> = {}): ActiveProposalView => ({
  proposal: {
    genres: ['rock'],
    songs: [
      { title: 'Uno', artist: 'X' },
      { title: 'Dos', artist: 'Y' },
    ],
    artists: [],
  },
  foundCount: 1,
  fittingCount: 1,
  playingCount: 1,
  missingSongs: [{ title: 'Dos', artist: 'Y' }],
  missingArtists: [],
  ...overrides,
});

function renderCard(overrides: Partial<AiProposalCardProps> = {}) {
  const props: AiProposalCardProps = {
    brief,
    active: null,
    onApply: vi.fn(() => ({
      status: 'applied' as const,
      proposedCount: 1,
      notFound: [],
      fittingCount: 1,
    })),
    onRemove: vi.fn(),
    ...overrides,
  };
  return { ...render(<AiProposalCard {...props} />), props };
}

const paste = (text: string): void => {
  fireEvent.change(screen.getByLabelText('Pega aquí la respuesta'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar propuesta' }));
};

describe('AiProposalCard', () => {
  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('copia la petición con lo que apetece', async () => {
    renderCard();
    fireEvent.change(screen.getByLabelText(/qué te apetece hoy/i), {
      target: { value: 'Rock alegre' },
    });
    fireEvent.click(screen.getByRole('button', { name: /copiar petición/i }));
    expect(await screen.findByText(/petición copiada/i)).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(buildRequestText(brief, 'Rock alegre'));
  });

  it('si no se puede copiar muestra el texto seleccionado', async () => {
    writeText.mockRejectedValue(new Error('denegado'));
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: /copiar petición/i }));
    const field = await screen.findByLabelText<HTMLTextAreaElement>('Petición para tu asistente');
    expect(field).toHaveValue(buildRequestText(brief, ''));
    await waitFor(() => expect(field.selectionEnd).toBe(field.value.length));
  });

  it('avisa si el texto pegado no contiene una propuesta', () => {
    const { props } = renderCard();
    paste('hola');
    expect(screen.getByRole('alert')).toHaveTextContent(/no encontramos una propuesta/i);
    expect(props.onApply).not.toHaveBeenCalled();
  });

  it('aplica una respuesta válida', () => {
    const { props } = renderCard();
    paste('Aquí tienes: {"songs":[{"title":"Uno","artist":"X"}]}');
    expect(props.onApply).toHaveBeenCalledWith({
      genres: [],
      songs: [{ title: 'Uno', artist: 'X' }],
      artists: [],
    });
  });

  it('muestra el resultado, lo que falta y permite quitarla', () => {
    const { props } = renderCard({ active: view() });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Encontrada 1 de 2 canciones. 1 suena en tu lista.',
    );
    expect(screen.getByRole('status')).toHaveTextContent('Géneros para esta sesión: Rock');
    expect(screen.getByText('Dos, Y')).toBeInTheDocument();
    expect(screen.getByText('Puedes subir una lista tuya que las incluya.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar propuesta' }));
    expect(props.onRemove).toHaveBeenCalledOnce();
  });

  it.each([
    [{ foundCount: 0, fittingCount: 0, playingCount: 0 }, /ninguna de estas canciones/i],
    [{ fittingCount: 0, playingCount: 0 }, /Están en tu catálogo, pero no coinciden con el ritmo de esta sesión\./],
  ])('explica por qué no suena ninguna: %j', (overrides, message) => {
    renderCard({ active: view(overrides) });
    expect(screen.getByRole('status')).toHaveTextContent(message);
  });

  it('al aplicarse no deja el foco perdido', () => {
    const { rerender, props } = renderCard();
    rerender(<AiProposalCard {...props} active={view()} />);
    expect(document.activeElement).not.toBe(document.body);
  });
});
