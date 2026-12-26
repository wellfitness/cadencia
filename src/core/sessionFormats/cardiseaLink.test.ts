import { describe, expect, it } from 'vitest';
import { readCardiseaHash } from './cardiseaLink';

const VALID =
  '#cardisea=PHdvcmtvdXRfZmlsZT48bmFtZT5OacOxbyB5IHNlcmllczwvbmFtZT48c3BvcnRUeXBlPmJpa2U8L3Nwb3J0VHlwZT48d29ya291dD48V2FybXVwIER1cmF0aW9uPSI2MDAiIFBvd2VyTG93PSIwLjUiIFBvd2VySGlnaD0iMC43NSIvPjxNYXhFZmZvcnQgRHVyYXRpb249IjMwIi8-PFN0ZWFkeVN0YXRlIER1cmF0aW9uPSIyNDAiIFBvd2VyPSIwLjUiLz48L3dvcmtvdXQ-PC93b3Jrb3V0X2ZpbGU-';

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('readCardiseaHash', () => {
  it('lee nombre con eñe, calentamiento, sprint y recuperación', () => {
    const result = readCardiseaHash(VALID);
    if (result.status !== 'ok') throw new Error(result.status);
    expect(result.plan.name).toBe('Niño y series');
    expect(result.plan.sport).toBe('bike');
    expect(
      result.plan.items.map((i) => (i.type === 'block' ? [i.block.zone, i.block.durationSec] : null)),
    ).toEqual([
      [3, 600],
      [6, 30],
      [1, 240],
    ]);
  });

  it('sin sesión en la dirección no hace nada', () => {
    for (const h of ['', '#', '#otra', '#cardiseas=abc']) {
      expect(readCardiseaHash(h)).toEqual({ status: 'none' });
    }
  });

  it('lo estropeado se rechaza sin lanzar errores', () => {
    for (const h of [
      '#cardisea=',
      '#cardisea=%%%',
      '#cardisea=aG9sYQ',
      '#cardisea=_w',
      `#cardisea=${'A'.repeat(60001)}`,
    ]) {
      expect(readCardiseaHash(h), h.slice(0, 20)).toEqual({ status: 'invalid' });
    }
  });

  it('rechaza una sesión de correr (sportType run)', () => {
    const runXml =
      '<workout_file><name>Carrera</name><sportType>run</sportType><workout><SteadyState Duration="300" Power="0.7"/></workout></workout_file>';
    const hash = `#cardisea=${encodeBase64Url(runXml)}`;
    expect(readCardiseaHash(hash)).toEqual({ status: 'invalid' });
  });

  it('rechaza duraciones y repeticiones desorbitadas, y admite hasta cuatro horas', () => {
    const link = (block: string): string =>
      `#cardisea=${encodeBase64Url(`<workout_file><name>x</name><sportType>bike</sportType><workout>${block}</workout></workout_file>`)}`;
    const intervals = (repeat: string): string =>
      `<IntervalsT Repeat="${repeat}" OnDuration="30" OffDuration="30" OnPower="1.3" OffPower="0.5"/>`;

    for (const block of [
      intervals('1000000000'),
      intervals('241'),
      '<SteadyState Duration="1e300" Power="0.7"/>',
      '<SteadyState Duration="14401" Power="0.7"/>',
    ]) {
      expect(readCardiseaHash(link(block)), block).toEqual({ status: 'invalid' });
    }
    for (const block of [intervals('240'), '<SteadyState Duration="14400" Power="0.7"/>']) {
      expect(readCardiseaHash(link(block)).status, block).toBe('ok');
    }

    const seconds = (n: number): string => '<SteadyState Duration="1" Power="0.7"/>'.repeat(n);
    const repeated = (repeat: number): string =>
      `<IntervalsT Repeat="${repeat}" OnDuration="1" OffDuration="1" OnPower="1.3" OffPower="0.5"/>`;
    expect(readCardiseaHash(link(seconds(1000))).status).toBe('ok');
    expect(readCardiseaHash(link(seconds(1001)))).toEqual({ status: 'invalid' });
    expect(readCardiseaHash(link(repeated(500))).status).toBe('ok');
    expect(readCardiseaHash(link(repeated(501)))).toEqual({ status: 'invalid' });
  });

  it('rechaza un XML con DOCTYPE o entidades propias', () => {
    const body =
      '<workout_file><name>x</name><sportType>bike</sportType><workout><SteadyState Duration="300" Power="0.7"/></workout></workout_file>';
    expect(readCardiseaHash(`#cardisea=${encodeBase64Url(body)}`).status).toBe('ok');
    for (const head of ['<!DOCTYPE workout_file>', '<!doctype workout_file [<!ENTITY a "b">]>']) {
      expect(readCardiseaHash(`#cardisea=${encodeBase64Url(head + body)}`), head).toEqual({ status: 'invalid' });
    }
  });
});
