import { describe, it, expect } from 'vitest'
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom } from '@/helpers/chat/room.js'
import { newSession, passTemplate } from '@/helpers/chat/presence.js'
import { simplify, toShared, toScreen, strokeEvent, readStroke, visibleStrokes, chalkiness, LIFETIME, MAX_POINTS } from '@/helpers/chat/scribble.js'

const NOW = 1_800_000_000
const room = openRoom(newRoomKey())
const ana = generateSecretKey()

function ready(who = ana, inRoom = room) {
  const session = newSession()
  return { session, pass: finalizeEvent(passTemplate(inRoom, session.pubkey, NOW), who) }
}

describe('strokes', () => {
  it('go through the room with who drew them', () => {
    const me = ready()
    const outer = strokeEvent(room, me, { color: 2, width: 1, points: [[10, 20], [30, 40]] }, NOW)
    expect(outer.tags).toEqual([['expiration', String(NOW + LIFETIME)]])
    expect(readStroke(room, outer, NOW + 5)).toMatchObject({ who: getPublicKey(ana), color: 2, width: 1, points: [[10, 20], [30, 40]], t: NOW })
  })

  it('can wipe the board', () => {
    expect(readStroke(room, strokeEvent(room, ready(), { wipe: true }, NOW), NOW)).toMatchObject({ wipe: true, who: getPublicKey(ana) })
  })

  it('need a pass for the key that drew them, from this room', () => {
    const me = ready()
    const stranger = { session: newSession(), pass: me.pass }
    expect(readStroke(room, strokeEvent(room, stranger, { points: [[1, 1]] }, NOW), NOW)).toBe(null)
    expect(readStroke(room, strokeEvent(room, ready(ana, openRoom(newRoomKey())), { points: [[1, 1]] }, NOW), NOW)).toBe(null)
    expect(readStroke(room, strokeEvent(room, { session: newSession(), pass: null }, { points: [[1, 1]] }, NOW), NOW)).toBe(null)
  })

  it('turn down nonsense and washed-away chalk', () => {
    const me = ready()
    expect(readStroke(room, strokeEvent(room, me, { color: 99, points: [[1, 1]] }, NOW), NOW)).toBe(null)
    expect(readStroke(room, strokeEvent(room, me, { points: [[1, 5000]] }, NOW), NOW)).toBe(null)
    expect(readStroke(room, strokeEvent(room, me, { points: [] }, NOW), NOW)).toBe(null)
    expect(readStroke(room, strokeEvent(room, me, { points: [[1, 1]] }, NOW), NOW + LIFETIME + 1)).toBe(null)
    expect(readStroke(openRoom(newRoomKey()), strokeEvent(room, me, { points: [[1, 1]] }, NOW), NOW)).toBe(null)
  })

  it('keep at most MAX_POINTS points', () => {
    const points = Array.from({ length: MAX_POINTS + 50 }, (_, i) => [i % 1000, 5])
    expect(readStroke(room, strokeEvent(room, ready(), { points }, NOW), NOW).points).toHaveLength(MAX_POINTS)
  })
})

describe('points', () => {
  it('drop the ones too close together, keeping the ends', () => {
    expect(simplify([[0, 0], [1, 0], [2, 0], [10, 0], [11, 0]])).toEqual([[0, 0], [10, 0], [11, 0]])
    expect(simplify([[0, 0]])).toEqual([[0, 0]])
  })

  it('travel as shares of the screen', () => {
    const shared = toShared([[50, 100], [500, 2000], [-5, 10]], 500, 1000)
    expect(shared).toEqual([[100, 100], [1000, 1000], [0, 10]])
    expect(toScreen([[100, 100]], 1000, 2000)).toEqual([[100, 200]])
  })
})

describe('the board', () => {
  const stroke = (id, t, extra = {}) => ({ id, t, points: [[1, 1]], ...extra })

  it('shows what was drawn since the last wipe, oldest first', () => {
    const strokes = [stroke('c', NOW + 30), stroke('a', NOW), stroke('w', NOW + 10, { wipe: true }), stroke('b', NOW + 20)]
    expect(visibleStrokes(strokes, NOW + 40).map(s => s.id)).toEqual(['b', 'c'])
  })

  it('forgets what washed away and keeps the newest', () => {
    const strokes = [stroke('old', NOW - LIFETIME), stroke('x', NOW), stroke('y', NOW + 1), stroke('z', NOW + 2)]
    expect(visibleStrokes(strokes, NOW + 10, 2).map(s => s.id)).toEqual(['y', 'z'])
  })

  it('fades like chalk', () => {
    expect(chalkiness({ t: NOW }, NOW + 60)).toBe(1)
    expect(chalkiness({ t: NOW }, NOW + LIFETIME - 1)).toBeCloseTo(0.25, 1)
  })
})
