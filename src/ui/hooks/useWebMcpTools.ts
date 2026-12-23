import { useEffect, useRef } from 'react';
import {
  formatSessionBrief,
  parseMusicProposal,
  PROPOSAL_LIMITS,
  type MusicProposal,
  type SessionBrief,
} from '@core/proposal';
import { MACRO_GENRES } from '@core/tracks';
import { registerAgentTools, type AgentTool } from '@integrations/webmcp';
import type { ProposalOutcome } from './useAiProposal';

export interface UseWebMcpToolsArgs {
  brief: SessionBrief;
  onApply: (proposal: MusicProposal) => ProposalOutcome;
}

const TEXT_SCHEMA = { type: 'string', maxLength: PROPOSAL_LIMITS.textLength };

const PROPOSAL_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    genres: {
      type: 'array',
      items: { type: 'string', enum: MACRO_GENRES.map((genre) => genre.id) },
      description: 'Géneros para esta sesión. Opcional.',
    },
    allEnergetic: {
      type: 'boolean',
      description: 'true solo si la persona quiere energía en toda la sesión.',
    },
    songs: {
      type: 'array',
      maxItems: PROPOSAL_LIMITS.songs,
      items: {
        type: 'object',
        properties: {
          title: TEXT_SCHEMA,
          artist: TEXT_SCHEMA,
          section: {
            type: 'integer',
            minimum: 1,
            description: 'Número de tramo del resumen, si encaja especialmente bien ahí.',
          },
        },
        required: ['title', 'artist'],
      },
    },
    artists: {
      type: 'array',
      maxItems: PROPOSAL_LIMITS.artists,
      items: TEXT_SCHEMA,
      description: 'Artistas de los que vale cualquier canción. Opcional.',
    },
  },
};

/** Respuesta para el asistente. No repite los textos que ha enviado. */
function describeOutcome(outcome: ProposalOutcome, ignored: number): Record<string, unknown> {
  if (outcome.status === 'needs_confirmation') {
    return {
      status: outcome.status,
      message:
        'La persona ha cambiado canciones a mano. Pídele que confirme en la página si quiere una lista nueva.',
    };
  }
  return {
    status: outcome.status,
    proposed: outcome.proposedCount,
    found: outcome.proposedCount - outcome.notFound.length,
    notFound: outcome.notFound.map((index) => index + 1),
    fitsTempo: outcome.fittingCount,
    ignored,
  };
}

/**
 * Ofrece la sesión al asistente de IA del navegador mientras el componente está
 * montado. Lee los valores por ref para no volver a registrar en cada repintado.
 */
export function useWebMcpTools(args: UseWebMcpToolsArgs): void {
  const argsRef = useRef(args);
  useEffect(() => {
    argsRef.current = args;
  });

  useEffect(() => {
    const tools: AgentTool[] = [
      {
        name: 'get_session_music_brief',
        description:
          'Resumen de la sesión de cardio para elegir su música: tramos en orden, BPM que encajan, canciones necesarias y géneros admitidos. Úsala antes de proponer.',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        execute: () => Promise.resolve(formatSessionBrief(argsRef.current.brief)),
      },
      {
        name: 'propose_music',
        description:
          'Aplica una propuesta de canciones a esta sesión. Si tienes acceso al Spotify de la persona, ten en cuenta lo que escucha. Propón el doble de las necesarias, porque algunas no estarán en su catálogo. No inventes BPM. Cada llamada sustituye a la anterior. En notFound recibes las posiciones, desde 1, que no están en el catálogo.',
        inputSchema: PROPOSAL_SCHEMA,
        execute: (input) => {
          const result = parseMusicProposal(input);
          return Promise.resolve(
            result.ok
              ? describeOutcome(argsRef.current.onApply(result.proposal), result.ignoredCount)
              : { status: 'invalid', error: result.error },
          );
        },
      },
    ];
    return registerAgentTools(tools);
  }, []);
}
