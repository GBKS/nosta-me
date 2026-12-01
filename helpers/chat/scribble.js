import { finalizeEvent, verifyEvent } from 'nostr-tools/pure'
import * as nip44 from 'nostr-tools/nip44'
import { passSession } from '@/helpers/chat/presence.js'

/*

The room's chalkboard: everyone can scribble on the sky behind the
messages. It's chalk, so it washes away after a day, and anyone can wipe
the board clean.

Each stroke is its own event, wrapped and encrypted with the room key like
everything else, but with a wrapper kind of its own so doodles never crowd
messages out of the room's history. Strokes are signed by your throwaway
key with your pass along (see presence.js), so drawing doesn't ask for a
signature every line.

Points are kept as fractions of the screen (0 to 1000 across and down), so
a doodle lands in about the same place on every screen.

 */

export const SCRIBBLE_KIND = 8647 // the wrapper, signed by the room key
export const STROKE_KIND = 8648 // inside: signed by the throwaway key

export const LIFETIME = 24 * 3600
export const MAX_POINTS = 400
export const SCALE = 1000

export const COLORS = ['#ffffff', '#ffd45e', '#ff8a8a', '#7dffa8', '#8ad8ff', '#d49aff']
export const WIDTHS = [4, 9, 18]

// Leaves out points too close to the last one kept, so a slow line isn't
// hundreds of points. Points are [x, y] in pixels.
export function simplify(points, minDistance = 4) {
  if(points.length <= 2) return points.slice()
  const kept = [points[0]]
  for(let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const [lx, ly] = kept[kept.length - 1]
    if(Math.hypot(x - lx, y - ly) >= minDistance) kept.push(points[i])
  }
  kept.push(points[points.length - 1])
  return kept
}

// Pixels on a screen of `width` by `height` to whole numbers out of SCALE.
export function toShared(points, width, height) {
  return points.map(([x, y]) => [
    Math.max(0, Math.min(SCALE, Math.round(x / width * SCALE))),
    Math.max(0, Math.min(SCALE, Math.round(y / height * SCALE)))
  ])
}

export function toScreen(points, width, height) {
  return points.map(([x, y]) => [x / SCALE * width, y / SCALE * height])
}

// The wrapped stroke to publish. `wipe` instead clears the board.
export function strokeEvent(room, { session, pass }, { color = 0, width = 1, points = [], wipe = false }, now = Math.floor(Date.now() / 1000)) {
  const content = wipe ? { wipe: true } : { c: color, w: width, p: points.slice(0, MAX_POINTS) }
  const stroke = finalizeEvent({
    kind: STROKE_KIND,
    created_at: now,
    tags: [['room', room.pubkey]],
    content: JSON.stringify(content)
  }, session.secret)

  return finalizeEvent({
    kind: SCRIBBLE_KIND,
    created_at: now,
    tags: [['expiration', String(now + LIFETIME)]],
    content: nip44.encrypt(JSON.stringify({ stroke, pass }), room.conversationKey)
  }, room.secret)
}

const isPoint = point => Array.isArray(point) && point.length == 2 && point.every(n => Number.isInteger(n) && n >= 0 && n <= SCALE)

// What a stroke says: { id, who, t, color, width, points } or
// { id, who, t, wipe: true }, or null if it doesn't hold up.
export function readStroke(room, outer, now = Math.floor(Date.now() / 1000)) {
  if(!outer || outer.kind != SCRIBBLE_KIND || outer.pubkey != room.pubkey) return null

  let body
  try {
    body = JSON.parse(nip44.decrypt(outer.content, room.conversationKey))
  } catch(error) {
    return null
  }
  if(!body || typeof body != 'object') return null

  const { stroke, pass } = body
  if(!stroke || typeof stroke != 'object' || stroke.kind != STROKE_KIND || typeof stroke.content != 'string') return null
  if(!Array.isArray(stroke.tags) || !stroke.tags.some(tag => tag[0] == 'room' && tag[1] == room.pubkey)) return null
  if(now - stroke.created_at > LIFETIME || stroke.created_at - now > 600) return null
  // The pass has to be good when the stroke was drawn
  if(!pass || passSession(room, pass, stroke.created_at) != stroke.pubkey) return null

  let content
  try {
    content = JSON.parse(stroke.content)
  } catch(error) {
    return null
  }
  if(!content || typeof content != 'object') return null

  try {
    if(!verifyEvent(stroke)) return null
  } catch(error) {
    return null
  }

  const base = { id: stroke.id, who: pass.pubkey, t: stroke.created_at }
  if(content.wipe === true) return { ...base, wipe: true }

  const { c, w, p } = content
  if(!Number.isInteger(c) || c < 0 || c >= COLORS.length) return null
  if(!Number.isInteger(w) || w < 0 || w >= WIDTHS.length) return null
  if(!Array.isArray(p) || p.length < 1 || p.length > MAX_POINTS || !p.every(isPoint)) return null

  return { ...base, color: c, width: w, points: p }
}

// The strokes to show, oldest first: those since the last wipe that haven't
// washed away yet, and at most `limit` of them.
export function visibleStrokes(strokes, now = Math.floor(Date.now() / 1000), limit = 300) {
  let wiped = 0
  for(const stroke of strokes) {
    if(stroke.wipe && stroke.t > wiped) wiped = stroke.t
  }
  const shown = strokes
    .filter(stroke => !stroke.wipe && stroke.t >= wiped && now - stroke.t < LIFETIME)
    .sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1))
  return shown.slice(-limit)
}

// How strongly a stroke shows: full for the first hours, fading like chalk.
export function chalkiness(stroke, now = Math.floor(Date.now() / 1000)) {
  const age = now - stroke.t
  if(age < 3 * 3600) return 1
  return Math.max(0.25, 1 - (age - 3 * 3600) / (LIFETIME - 3 * 3600) * 0.75)
}
