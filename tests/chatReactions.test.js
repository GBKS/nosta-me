import { describe, it, expect } from 'vitest'
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom, messageTemplate, reactionTemplate, wrap, unwrap, expirationOf, INNER } from '@/helpers/chat/room.js'
import { createConversation, addInner, reactionsOf, explode, blocksOf } from '@/helpers/chat/conversation.js'
import { arcPoints } from '@/helpers/chat/motion.js'

const NOW = 1_800_000_000
const room = openRoom(newRoomKey())
const ana = generateSecretKey()
const bo = generateSecretKey()

function said(text, who = ana, t = NOW, options) {
  return finalizeEvent(messageTemplate(room, text, t, options), who)
}

function reacted(message, emoji, size, who = bo, t = NOW + 1) {
  return finalizeEvent(reactionTemplate(room, message, emoji, size, t), who)
}

describe('reactions', () => {
  it('go through the room and hang off their message', () => {
    const conversation = createConversation()
    const message = said('hi')
    addInner(conversation, message, { now: NOW })
    const inner = unwrap(room, wrap(room, reacted(message, '🔥', 3)))
    expect(inner.kind).toBe(INNER.REACTION)
    const result = addInner(conversation, inner, { now: NOW })
    expect(result.reaction).toMatchObject({ target: message.id, emoji: '🔥', size: 3 })
    expect(reactionsOf(conversation, message.id)).toEqual([{ emoji: '🔥', count: 1, size: 3, people: [getPublicKey(bo)], mine: false }])
  })

  it('count one of each emoji per person, the biggest one', () => {
    const conversation = createConversation()
    const message = said('hi')
    addInner(conversation, message, { now: NOW })
    addInner(conversation, reacted(message, '😂', 1), { now: NOW })
    expect(addInner(conversation, reacted(message, '😂', 1, bo, NOW + 2), { now: NOW })).toBe(null)
    expect(addInner(conversation, reacted(message, '😂', 2, bo, NOW + 3), { now: NOW }).reaction.size).toBe(2)
    addInner(conversation, reacted(message, '😂', 1, ana, NOW + 4), { now: NOW })
    addInner(conversation, reacted(message, '🎉', 1, ana, NOW + 5), { now: NOW })

    const me = getPublicKey(ana)
    expect(reactionsOf(conversation, message.id, me)).toEqual([
      { emoji: '😂', count: 2, size: 2, people: [getPublicKey(bo), me], mine: true },
      { emoji: '🎉', count: 1, size: 1, people: [me], mine: true }
    ])
  })

  it('turn down unknown emoji, sizes and targets', () => {
    const conversation = createConversation()
    const message = said('hi')
    const weird = (changes) => addInner(conversation, finalizeEvent({ ...reactionTemplate(room, message, '🔥', 1, NOW), ...changes }, bo), { now: NOW })
    expect(weird({ content: 'lol' })).toBe(null)
    expect(weird({ tags: [['room', room.pubkey], ['e', message.id], ['size', '9']] })).toBe(null)
    expect(weird({ tags: [['room', room.pubkey], ['e', 'nope']] })).toBe(null)
  })

  it('do not change how messages are grouped', () => {
    const conversation = createConversation()
    const message = said('hi')
    addInner(conversation, message, { now: NOW })
    addInner(conversation, reacted(message, '❤️', 1), { now: NOW })
    expect(blocksOf(conversation.messages)).toHaveLength(1)
  })
})

describe('TNT', () => {
  it('carries its expiration inside and outside', () => {
    const inner = said('boom', ana, NOW, { fuse: 30 })
    expect(expirationOf(inner)).toBe(NOW + 30)
    expect(wrap(room, inner).tags).toEqual([['expiration', String(NOW + 30)]])
    expect(wrap(room, said('plain')).tags).toEqual([])
  })

  it('only takes the fuses there are', () => {
    expect(expirationOf(said('x', ana, NOW, { fuse: 5 }))).toBe(0)
    expect(expirationOf(said('x', ana, NOW, { fuse: 3600 }))).toBe(NOW + 3600)
  })

  it('blows up when its time is up, with its reactions', () => {
    const conversation = createConversation()
    const tnt = said('boom', ana, NOW, { fuse: 30 })
    const plain = said('stays', bo, NOW + 1)
    addInner(conversation, tnt, { now: NOW })
    addInner(conversation, plain, { now: NOW })
    addInner(conversation, reacted(tnt, '🔥', 1), { now: NOW })
    expect(conversation.messages[0].expires).toBe(NOW + 30)

    expect(explode(conversation, NOW + 29)).toEqual([])
    expect(explode(conversation, NOW + 30).map(message => message.id)).toEqual([tnt.id])
    expect(conversation.messages.map(message => message.id)).toEqual([plain.id])
    expect(reactionsOf(conversation, tnt.id)).toEqual([])
    // It doesn't come back if a relay sends it again
    expect(addInner(conversation, tnt, { now: NOW + 1 })).toBe(null)
  })

  it('is not shown at all if it blew up before you came', () => {
    const conversation = createConversation()
    expect(addInner(conversation, said('old boom', ana, NOW, { fuse: 30 }), { now: NOW + 60 })).toBe(null)
    expect(conversation.messages).toEqual([])
  })
})

describe('thrown things', () => {
  it('fly out and fall', () => {
    const points = arcPoints({ angle: -Math.PI / 2, speed: 400, gravity: 900, seconds: 1, steps: 10 })
    expect(points[0]).toEqual({ x: 0, y: 0 })
    const top = Math.min(...points.map(point => point.y))
    expect(top).toBeLessThan(-50)
    expect(points[points.length - 1].y).toBeGreaterThan(top)
  })
})
