import { describe, expect, it } from 'vitest';
import { extractProposalFromText, parseMusicProposal } from './parse';
import type { MusicProposal, ParseProposalResult } from './types';

function proposalOf(result: ParseProposalResult): MusicProposal {
  if (!result.ok) throw new Error(`Se esperaba una propuesta válida: ${result.error}`);
  return result.proposal;
}

const jump = { title: 'Jump', artist: 'Van Halen' };

describe('parseMusicProposal', () => {
  it('acepta una propuesta completa y recorta espacios', () => {
    const result = parseMusicProposal({
      genres: ['rock'],
      allEnergetic: true,
      songs: [{ title: ' Jump ', artist: 'Van Halen', section: 2 }],
      artists: ['Queen'],
    });
    expect(result).toEqual({
      ok: true,
      ignoredCount: 0,
      proposal: {
        genres: ['rock'],
        allEnergetic: true,
        songs: [{ title: 'Jump', artist: 'Van Halen', section: 2 }],
        artists: ['Queen'],
      },
    });
  });

  it('completa los campos ausentes sin inventar allEnergetic', () => {
    const proposal = proposalOf(parseMusicProposal({ songs: [jump] }));
    expect(proposal).toEqual({ genres: [], songs: [jump], artists: [] });
    expect('allEnergetic' in proposal).toBe(false);
  });

  it('ignora géneros desconocidos y los cuenta', () => {
    const result = parseMusicProposal({ genres: ['ROCK', 'reggaeton', 'rock'] });
    expect(result).toMatchObject({ ok: true, ignoredCount: 1, proposal: { genres: ['rock'] } });
  });

  it('descarta BPM, URIs y cualquier campo ajeno', () => {
    const proposal = proposalOf(
      parseMusicProposal({ songs: [{ ...jump, bpm: 120, uri: 'x' }], extra: 1 }),
    );
    expect(proposal).toEqual({ genres: [], songs: [jump], artists: [] });
  });

  it.each([0, 1.5, -1, '2', null])('conserva la canción si el tramo es %j', (section) => {
    expect(proposalOf(parseMusicProposal({ songs: [{ ...jump, section }] })).songs).toEqual([jump]);
  });

  it('descarta y cuenta las entradas incompletas', () => {
    const result = parseMusicProposal({
      songs: [jump, { title: 'Sin artista' }, { title: ' ', artist: 'X' }, 'texto', null],
      artists: ['Queen', 3, ' '],
    });
    expect(result).toMatchObject({
      ok: true,
      ignoredCount: 6,
      proposal: { songs: [jump], artists: ['Queen'] },
    });
  });

  it('admite los máximos y rechaza lo que los supera', () => {
    const songs = (n: number): unknown[] => Array.from({ length: n }, () => jump);
    const artists = (n: number): string[] => Array.from({ length: n }, (_, i) => `Artista ${i}`);
    expect(parseMusicProposal({ songs: songs(100) }).ok).toBe(true);
    expect(parseMusicProposal({ songs: songs(101) })).toEqual({ ok: false, error: 'too_many_songs' });
    expect(parseMusicProposal({ artists: artists(30) }).ok).toBe(true);
    expect(parseMusicProposal({ artists: artists(31) })).toEqual({
      ok: false,
      error: 'too_many_artists',
    });
    expect(parseMusicProposal({ artists: ['a'.repeat(200)] }).ok).toBe(true);
    for (const input of [
      { artists: ['a'.repeat(201)] },
      { songs: [{ title: 'a'.repeat(201), artist: 'X' }] },
      { songs: [{ title: 'X', artist: 'a'.repeat(201) }] },
    ]) {
      expect(parseMusicProposal(input)).toEqual({ ok: false, error: 'text_too_long' });
    }
  });

  it.each([{}, { songs: [] }, { genres: ['x'] }, { genres: 'rock' }])(
    'avisa si no queda ninguna decisión: %j',
    (input) => {
      expect(parseMusicProposal(input)).toEqual({ ok: false, error: 'empty' });
    },
  );

  it('allEnergetic por sí solo ya es una decisión', () => {
    expect(parseMusicProposal({ allEnergetic: false }).ok).toBe(true);
  });

  it.each([null, undefined, [], 'hola', 3])('rechaza lo que no es un objeto: %j', (input) => {
    expect(parseMusicProposal(input)).toEqual({ ok: false, error: 'not_found' });
  });
});

describe('extractProposalFromText', () => {
  const titled = (title: string): string => JSON.stringify({ songs: [{ title, artist: 'X' }] });

  it('lee un bloque de código con texto alrededor', () => {
    const text = `Aquí tienes:\n\`\`\`json\n${titled('A')}\n\`\`\`\n¡Disfruta!`;
    expect(proposalOf(extractProposalFromText(text)).songs[0]?.title).toBe('A');
  });

  it('usa la última propuesta válida si hay varias', () => {
    const text = `Ejemplo: ${titled('A')} y {esto no}. Final: ${titled('B')} {nota}`;
    expect(proposalOf(extractProposalFromText(text)).songs[0]?.title).toBe('B');
  });

  it('encuentra la propuesta aunque antes haya una llave sin cerrar', () => {
    expect(proposalOf(extractProposalFromText(`Uso { así: ${titled('A')}`)).songs[0]?.title).toBe(
      'A',
    );
  });

  it('respeta llaves y comillas dentro de un título', () => {
    const title = 'a } b { "c"';
    expect(proposalOf(extractProposalFromText(titled(title))).songs[0]?.title).toBe(title);
  });

  it('devuelve el motivo si la propuesta se lee pero no es válida', () => {
    const songs = Array.from({ length: 101 }, () => jump);
    expect(extractProposalFromText(JSON.stringify({ songs }))).toEqual({
      ok: false,
      error: 'too_many_songs',
    });
  });

  it.each(['', 'hola', '{"songs":[', '{{{{'])('no encuentra nada en %j', (text) => {
    expect(extractProposalFromText(text)).toEqual({ ok: false, error: 'not_found' });
  });

  it('no se bloquea con miles de llaves sin cerrar', () => {
    expect(extractProposalFromText('{'.repeat(50_000))).toEqual({ ok: false, error: 'not_found' });
  });
});
