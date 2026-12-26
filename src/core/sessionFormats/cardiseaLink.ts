import {
  calculateTotalDurationSec,
  validateSessionPlan,
  type EditableSessionPlan,
} from '../segmentation/sessionPlan';
import { importZwo } from './zwo';

const HASH_PREFIX = '#cardisea=';
const MAX_PAYLOAD_LENGTH = 60000;
// Un enlace corto puede describir millones de bloques y agotar la memoria al
// desplegarlos. Las sesiones de Cardisea duran una hora como mucho.
const MAX_TOTAL_DURATION_SEC = 4 * 60 * 60;
// Con bloques de un segundo cabrian miles en ese tiempo. Cardisea llega a 200.
const MAX_BLOCKS = 1000;
// Las entidades anidadas se expanden dentro de DOMParser, antes de los topes.
// Cardisea nunca las escribe.
const DTD_PATTERN = /<!(?:DOCTYPE|ENTITY)/i;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export type CardiseaLinkResult =
  | { status: 'none' }
  | { status: 'invalid' }
  | { status: 'ok'; plan: EditableSessionPlan };

/**
 * Decodifica una cadena base64url estricta a texto UTF-8. Devuelve null si
 * el formato o la secuencia UTF-8 no son validos.
 */
function decodeBase64UrlUtf8(payload: string): string | null {
  if (!BASE64URL_PATTERN.test(payload)) return null;
  const remainder = payload.length % 4;
  if (remainder === 1) return null;
  const padded =
    remainder === 0 ? payload : payload + '='.repeat(4 - remainder);
  const base64 = padded.replace(/-/g, '+').replace(/_/g, '/');

  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Bloques que saldrian al desplegar el plan, contados sin desplegarlo. */
function countBlocks(plan: EditableSessionPlan): number {
  return plan.items.reduce(
    (total, item) => total + (item.type === 'block' ? 1 : item.blocks.length * item.repeat),
    0,
  );
}

/**
 * Lee una sesion enviada por Cardisea en el fragmento de la URL
 * (`window.location.hash`, incluyendo `#`). Solo acepta sesiones de ciclismo
 * validas y nunca lanza excepciones ante datos corruptos.
 */
export function readCardiseaHash(hash: string): CardiseaLinkResult {
  if (!hash.startsWith(HASH_PREFIX)) {
    return { status: 'none' };
  }

  const payload = hash.slice(HASH_PREFIX.length);
  if (payload.length === 0 || payload.length > MAX_PAYLOAD_LENGTH) {
    return { status: 'invalid' };
  }

  const xml = decodeBase64UrlUtf8(payload);
  if (xml === null || DTD_PATTERN.test(xml)) {
    return { status: 'invalid' };
  }

  const parsed = importZwo(xml);
  if (!parsed.ok) {
    return { status: 'invalid' };
  }

  if (parsed.plan.sport !== 'bike') {
    return { status: 'invalid' };
  }

  const validation = validateSessionPlan(parsed.plan);
  if (!validation.ok) {
    return { status: 'invalid' };
  }

  // Negado para rechazar tambien NaN.
  if (!(calculateTotalDurationSec(parsed.plan) <= MAX_TOTAL_DURATION_SEC)) {
    return { status: 'invalid' };
  }

  if (countBlocks(parsed.plan) > MAX_BLOCKS) {
    return { status: 'invalid' };
  }

  return { status: 'ok', plan: parsed.plan };
}
