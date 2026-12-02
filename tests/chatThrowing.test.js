import { describe, it, expect } from 'vitest'
import { generateSecretKey, finalizeEvent, getPublicKey } from 'nostr-tools/pure'
import { newRoomKey, openRoom } from '@/helpers/chat/room.js'
import { newSession, passTemplate, signalEvent, readSignal, createPresence, applySignal, hereNow } from '@/helpers/chat/presence.js'
import { THINGS, throwState, throwIn, thingNamed } from '@/helpers/chat/throwing.js'
import { splatPath } from '@/helpers/chat/motion.js'

const NOW = 1_800_000_000
const bo = getPublicKey(generateSecretKey())

describe('things to throw', () => {
  it('each splat or burst into bits, with a word', () => {
    THINGS.forEach(thing => {
      expect(thing.emoji && thing.label && thing.word).toBeTruthy()
      expect(!!thing.splat != !!thing.bits).toBe(true)
    })
    expect(thingNamed('pie').emoji).toBe('🥧')
    expect(thingNamed('brick')).toBe(null)
  })

  it('name what and who in signals', () => {
    expect(throwIn(throwState('tomato', bo))).toEqual({ thing: 'tomato', target: bo })
    expect(throwIn(throwState('brick', bo))).toBe(null)
    expect(throwIn('throw:tomato:bo')).toBe(null)
    expect(throwIn('here')).toBe(null)
    expect(throwIn(null)).toBe(null)
  })

  it('splat in a closed shape', () => {
    const d = splatPath(30, () => 0.5)
    expect(d.startsWith('M')).toBe(true)
    expect(d.endsWith('Z')).toBe(true)
    expect(d.match(/Q/g)).toHaveLength(14)
  })
})

describe('throws as signals', () => {
  const room = openRoom(newRoomKey())
  const ana = generateSecretKey()
  const session = newSession()
  const pass = finalizeEvent(passTemplate(room, session.pubkey, NOW), ana)

  it('go out with a pass and come back as a throw from someone at someone', () => {
    const signal = readSignal(room, signalEvent(room, { session, pass, state: throwState('heart', bo) }, NOW), NOW)
    expect(signal).toMatchObject({ who: getPublicKey(ana), guest: false, state: 'throw', thing: 'heart', target: bo })
  })

  it('turn down things nobody can throw', () => {
    expect(readSignal(room, signalEvent(room, { session, pass, state: 'throw:brick:' + bo }, NOW), NOW)).toBe(null)
  })

  it('come from nobody when a guest sends one', () => {
    const signal = readSignal(room, signalEvent(room, { session: newSession(), state: throwState('pie', bo) }, NOW), NOW)
    expect(signal).toMatchObject({ who: null, guest: true, state: 'throw' })
  })

  it('count as being here', () => {
    const presence = createPresence()
    applySignal(presence, readSignal(room, signalEvent(room, { session, pass, state: throwState('pie', bo) }, NOW), NOW))
    expect(hereNow(presence, null, NOW).people).toEqual([getPublicKey(ana)])
  })
})
