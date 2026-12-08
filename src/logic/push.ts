import type { V3 } from './vec';

/** Scatola allineata agli assi: centro e mezze misure. */
export interface Box {
  center: V3;
  half: V3;
}

/** Quanto può stare sotto il bordo di una scatola chi ci finisce dentro dall'alto per esserci messo sopra. */
export const STEP_ONTO = 0.35;
/** Tolleranza: chi poggia sulla scatola (o la sfiora) non è dentro. */
const SKIN = 0.02;

/**
 * Di quanto spostare Spool (un cilindro verticale di raggio `radius`, con i piedi a `bottom` e la testa a
 * `top`, centrato in `pos`) perché esca da `box`. Zero se non si toccano.
 *
 * Serve per i pezzi che si muovono a scatti di teletrasporto (il manico del ferro): il character controller
 * di Rapier ferma Spool quando è lui a muoversi contro un ostacolo, ma se è l'ostacolo a entrare in Spool non
 * lo spinge fuori, e da dentro lo si attraversa.
 *
 * - Se i piedi sono appena sotto il bordo di sopra, Spool sale sopra (come un gradino).
 * - Altrimenti esce di lato, dalla parte più vicina: dal bordo, o dal lato meno affondato se il centro è dentro.
 */
export function pushOut(pos: V3, radius: number, bottom: number, top: number, box: Box): V3 {
  const { center: c, half: h } = box;
  const boxTop = c.y + h.y;
  if (bottom >= boxTop - SKIN || top <= c.y - h.y + SKIN) return { x: 0, y: 0, z: 0 };

  // Punto della scatola (in pianta) più vicino al centro di Spool.
  const nx = Math.max(c.x - h.x, Math.min(pos.x, c.x + h.x));
  const nz = Math.max(c.z - h.z, Math.min(pos.z, c.z + h.z));
  const dx = pos.x - nx;
  const dz = pos.z - nz;
  const d = Math.hypot(dx, dz);
  if (d >= radius - SKIN) return { x: 0, y: 0, z: 0 };

  if (boxTop - bottom <= STEP_ONTO) return { x: 0, y: boxTop - bottom, z: 0 };

  if (d > 1e-6) {
    // Centro fuori dalla scatola: si arretra lungo la direzione dal punto più vicino.
    const k = (radius - d) / d;
    return { x: dx * k, y: 0, z: dz * k };
  }
  // Centro dentro: si esce dal lato più vicino, su x o su z.
  const outX = h.x - Math.abs(pos.x - c.x) + radius;
  const outZ = h.z - Math.abs(pos.z - c.z) + radius;
  return outX < outZ
    ? { x: Math.sign(pos.x - c.x || 1) * outX, y: 0, z: 0 }
    : { x: 0, y: 0, z: Math.sign(pos.z - c.z || 1) * outZ };
}
