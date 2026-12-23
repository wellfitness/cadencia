import { useEffect, useId, useRef, useState } from 'react';
import {
  buildRequestText,
  extractProposalFromText,
  PROPOSAL_LIMITS,
  type MusicProposal,
  type ProposalError,
  type SessionBrief,
} from '@core/proposal';
import { getMacroById } from '@core/tracks';
import type { ActiveProposalView, ProposalOutcome } from '@ui/hooks/useAiProposal';
import { Button } from './Button';
import { Card } from './Card';
import { MaterialIcon } from './MaterialIcon';

export interface AiProposalCardProps {
  brief: SessionBrief;
  /** Propuesta aplicada, o null si no hay ninguna. */
  active: ActiveProposalView | null;
  onApply: (proposal: MusicProposal) => ProposalOutcome;
  onRemove: () => void;
}

const UPLOAD_HINT = 'Puedes subir una lista tuya que las incluya.';
const NOT_FOUND_MESSAGE =
  'No encontramos una propuesta en ese texto. Pega la respuesta completa de tu asistente.';
const TOO_MANY_MESSAGE = `La propuesta es demasiado larga. Pide a tu asistente un máximo de ${PROPOSAL_LIMITS.songs} canciones y ${PROPOSAL_LIMITS.artists} artistas.`;

const ERROR_MESSAGE: Record<ProposalError, string> = {
  not_found: NOT_FOUND_MESSAGE,
  empty: NOT_FOUND_MESSAGE,
  too_many_songs: TOO_MANY_MESSAGE,
  too_many_artists: TOO_MANY_MESSAGE,
  text_too_long:
    'Algún título o artista es demasiado largo. Pide a tu asistente que revise la propuesta.',
};

/** 16 px para que iOS no amplíe la página al enfocar. */
const FIELD_CLASSES =
  'mt-1 block w-full rounded-lg border-2 border-gris-300 bg-white px-3 py-2 text-base text-gris-800 focus:border-turquesa-700 focus:outline-none focus:ring-2 focus:ring-turquesa-200';

const MAX_WISH_LENGTH = 300;

/**
 * Pide ayuda a un asistente de IA externo sin conectar cuentas: se copia una
 * petición con los tramos de la sesión y se pega aquí la respuesta. Si el
 * navegador ofrece las herramientas al asistente, el resultado se ve igual.
 */
export function AiProposalCard({
  brief,
  active,
  onApply,
  onRemove,
}: AiProposalCardProps): JSX.Element {
  // Fuera del formulario para no perder el deseo al aplicar y quitar.
  const [wish, setWish] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const isActive = active !== null;
  const wasActiveRef = useRef(isActive);

  // Al aplicar o quitar desaparece el botón pulsado y el foco se perdería. Si
  // está en otro sitio (el cambio lo hizo un asistente), no se toca.
  useEffect(() => {
    if (wasActiveRef.current === isActive) return;
    wasActiveRef.current = isActive;
    if (document.activeElement === null || document.activeElement === document.body) {
      containerRef.current?.focus();
    }
  }, [isActive]);

  return (
    <Card
      title={isActive ? 'Propuesta aplicada' : 'Pide ayuda a tu asistente de IA'}
      titleIcon={isActive ? 'check_circle' : 'forum'}
    >
      <div ref={containerRef} tabIndex={-1} className="focus:outline-none">
        <div role="status">{active !== null && <ProposalResult active={active} />}</div>
        {active !== null ? (
          <>
            <MissingItems active={active} />
            <Button variant="secondary" size="sm" className="mt-4" onClick={onRemove}>
              Quitar propuesta
            </Button>
          </>
        ) : (
          <ProposalForm brief={brief} wish={wish} onWishChange={setWish} onApply={onApply} />
        )}
      </div>
    </Card>
  );
}

function describeSongs({ proposal, foundCount, fittingCount, playingCount }: ActiveProposalView): {
  summary: string;
  hint: string | null;
} {
  const total = proposal.songs.length;
  if (foundCount === 0) {
    return {
      summary: 'Ninguna de estas canciones está en tu catálogo.',
      hint: UPLOAD_HINT,
    };
  }
  const found = `${foundCount === 1 ? 'Encontrada' : 'Encontradas'} ${foundCount} de ${total} ${total === 1 ? 'canción' : 'canciones'}.`;
  if (fittingCount === 0) {
    return { summary: found, hint: 'Están en tu catálogo, pero no coinciden con el ritmo de esta sesión.' };
  }
  return {
    summary: `${found} ${playingCount} ${playingCount === 1 ? 'suena' : 'suenan'} en tu lista.`,
    hint: null,
  };
}

function ProposalResult({ active }: { active: ActiveProposalView }): JSX.Element {
  const { proposal, missingArtists } = active;
  const songs = proposal.songs.length > 0 ? describeSongs(active) : null;
  const genres = proposal.genres.map((id) => getMacroById(id)?.label ?? id);
  const artists = proposal.artists.filter((artist) => !missingArtists.includes(artist));
  return (
    <div className="space-y-2 text-sm text-gris-700 break-words">
      {songs !== null && (
        <p>
          <strong className="text-gris-800">{songs.summary}</strong>
          {songs.hint !== null && ` ${songs.hint}`}
        </p>
      )}
      {genres.length > 0 && <p>Géneros para esta sesión: {genres.join(', ')}</p>}
      {artists.length > 0 && <p>Artistas para esta sesión: {artists.join(', ')}</p>}
      {proposal.allEnergetic === true && <p>Toda la sesión con energía.</p>}
    </div>
  );
}

function MissingItems({ active }: { active: ActiveProposalView }): JSX.Element | null {
  const items = [
    ...active.missingSongs.map(({ title, artist }) => `${title}, ${artist}`),
    ...active.missingArtists,
  ];
  if (items.length === 0) return null;
  // Si no se encontró ninguna canción, el resumen ya lo sugiere.
  const alreadyHinted = active.proposal.songs.length > 0 && active.foundCount === 0;
  return (
    <>
      <details className="mt-2 text-sm text-gris-700">
        <summary className="cursor-pointer font-semibold text-turquesa-800 py-3">
          {items.length === 1
            ? 'Ver la que no está en tu catálogo'
            : `Ver las ${items.length} que no están en tu catálogo`}
        </summary>
        <ul className="list-disc space-y-1 pl-5 break-words">
          {items.map((item, i) => (
            <li key={`${i}-${item}`}>{item}</li>
          ))}
        </ul>
      </details>
      {!alreadyHinted && <p className="text-sm text-gris-700">{UPLOAD_HINT}</p>}
    </>
  );
}

type CopyState = 'idle' | 'copied' | 'failed';

interface ProposalFormProps {
  brief: SessionBrief;
  wish: string;
  onWishChange: (wish: string) => void;
  onApply: (proposal: MusicProposal) => ProposalOutcome;
}

function ProposalForm({ brief, wish, onWishChange, onApply }: ProposalFormProps): JSX.Element {
  const [response, setResponse] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const requestRef = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();
  const requestText = buildRequestText(brief, wish);

  useEffect(() => {
    if (copyState === 'failed') requestRef.current?.select();
  }, [copyState]);

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(requestText);
      setCopyState('copied');
    } catch {
      // Sin permiso o sin portapapeles: se muestra el texto para copiarlo a mano.
      setCopyState('failed');
    }
  };

  const handleApply = (): void => {
    const result = extractProposalFromText(response);
    if (!result.ok) {
      setError(ERROR_MESSAGE[result.error]);
      return;
    }
    setError(null);
    onApply(result.proposal);
  };

  return (
    <div className="space-y-4 text-sm text-gris-700">
      <p>
        Cuéntale qué te apetece escuchar y trae aquí su propuesta. Cadencia buscará esas canciones
        en tu catálogo y las colocará donde encajen con tu ritmo.
      </p>

      <div>
        <label className="block">
          <span className="font-semibold text-gris-800">¿Qué te apetece hoy?</span> (opcional)
          <input
            type="text"
            value={wish}
            maxLength={MAX_WISH_LENGTH}
            placeholder="Rock de los 80, alegre y para cantar"
            onChange={(e) => {
              onWishChange(e.target.value);
              setCopyState('idle');
            }}
            className={`${FIELD_CLASSES} min-h-[44px]`}
          />
        </label>
        <Button
          variant="secondary"
          iconLeft="content_copy"
          className="mt-3"
          onClick={() => void handleCopy()}
        >
          Copiar petición
        </Button>
        <p role="status" className="font-semibold text-gris-800">
          {copyState === 'copied' && (
            <span className="mt-2 block">Petición copiada. Pégala en tu asistente.</span>
          )}
          {copyState === 'failed' && (
            <span className="mt-2 block">
              No hemos podido copiarla. Selecciona el texto y cópialo.
            </span>
          )}
        </p>
        {copyState === 'failed' && (
          <textarea
            ref={requestRef}
            readOnly
            rows={6}
            value={requestText}
            aria-label="Petición para tu asistente"
            className={FIELD_CLASSES}
          />
        )}
        <p className="mt-2 text-gris-600">
          Incluye los tramos de tu sesión, no tus datos físicos. Si tu asistente está conectado a
          tu Spotify, le pediremos que tenga en cuenta lo que sueles escuchar.
        </p>
      </div>

      <div className="border-t border-gris-200 pt-4">
        <label className="block">
          <span className="font-semibold text-gris-800">Pega aquí la respuesta</span>
          <textarea
            rows={4}
            value={response}
            onChange={(e) => {
              setResponse(e.target.value);
              setError(null);
            }}
            aria-invalid={error !== null}
            aria-describedby={error !== null ? errorId : undefined}
            className={FIELD_CLASSES}
          />
        </label>
        {error !== null && (
          <p id={errorId} role="alert" className="mt-2 flex items-start gap-1.5 text-rosa-700">
            <MaterialIcon name="error_outline" size="small" className="flex-shrink-0" />
            {error}
          </p>
        )}
        <Button className="mt-3" disabled={response.trim() === ''} onClick={handleApply}>
          Aplicar propuesta
        </Button>
        <p className="mt-2 text-gris-600">
          Si pides evitar un estilo, tu asistente no lo propondrá, pero podría aparecer al
          completar la lista.
        </p>
      </div>
    </div>
  );
}
