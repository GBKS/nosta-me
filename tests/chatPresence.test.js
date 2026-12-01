import { describe, it, expect, beforeEach } from 'vitest'
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom } from '@/helpers/chat/room.js'
import {
  newSession, passTemplate, passSession, signalEvent, readSignal,
  createPresence, applySignal, stopTyping, hereNow, loadPass, savePass,
  PASS_DAYS, AWAY, TYPING
} from '@/helpers/chat/presence.js'

const NOW = 1_800_000_000

function person() {
  const secret = generateSecretKey()
  return { secret, pubkey: getPublicKey(secret) }
}

function passFor(room, someone, session, now = NOW) {
  return finalizeEvent(passTemplate(room, session.pubkey, now), someone.secret)
}

describe('signals', () => {
  const room = openRoom(newRoomKey())
  const ana = person()

  it('say who is here through a pass', () => {
    const session = newSession()
    const pass = passFor(room, ana, session)
    const signal = readSignal(room, signalEvent(room, { session, pass, state: 'typing' }, NOW), NOW + 2)
    expect(signal).toEqual({ who: ana.pubkey, guest: false, session: session.pubkey, state: 'typing', t: NOW })
  })

  it('count people without a pass as guests', () => {
    const session = newSession()
    const signal = readSignal(room, signalEvent(room, { session }, NOW), NOW)
    expect(signal).toMatchObject({ who: null, guest: true, state: 'here' })
  })

  it('do not let a pass vouch for someone else\'s throwaway key', () => {
    const pass = passFor(room, ana, newSession())
    expect(readSignal(room, signalEvent(room, { session: newSession(), pass }, NOW), NOW)).toBe(null)
  })

  it('do not take a pass from another room', () => {
    const other = openRoom(newRoomKey())
    const session = newSession()
    const pass = passFor(other, ana, session)
    expect(readSignal(room, signalEvent(room, { session, pass }, NOW), NOW)).toBe(null)
  })

  it('do not take a pass that ran out or was tampered with', () => {
    const session = newSession()
    const pass = passFor(room, ana, session)
    expect(passSession(room, pass, NOW + PASS_DAYS * 86400 + 1)).toBe(null)
    // A fresh copy, as it would come from a relay
    const tampered = { ...JSON.parse(JSON.stringify(pass)), content: JSON.stringify({ session: newSession().pubkey }) }
    expect(passSession(room, tampered, NOW)).toBe(null)
    const long = finalizeEvent({ ...passTemplate(room, session.pubkey, NOW), tags: [['room', room.pubkey], ['expiration', String(NOW + 365 * 86400)]] }, ana.secret)
    expect(passSession(room, long, NOW)).toBe(null)
  })

  it('ignore old signals, other rooms and nonsense', () => {
    const session = newSession()
    expect(readSignal(room, signalEvent(room, { session }, NOW), NOW + AWAY + 1)).toBe(null)
    expect(readSignal(openRoom(newRoomKey()), signalEvent(room, { session }, NOW), NOW)).toBe(null)
    expect(readSignal(room, signalEvent(room, { session, state: 'dancing' }, NOW), NOW)).toBe(null)
  })
})

describe('who is here', () => {
  const ana = person().pubkey
  const bo = person().pubkey
  const me = person().pubkey
  let presence

  beforeEach(() => {
    presence = createPresence()
  })

  const say = (who, session, state, t) => applySignal(presence, { who, guest: !who, session, state, t })

  it('lists people and guests, but not me', () => {
    say(ana, 's1', 'here', NOW)
    say(ana, 's2', 'here', NOW) // another tab
    say(me, 's3', 'here', NOW)
    say(null, 's4', 'here', NOW)
    expect(hereNow(presence, me, NOW)).toEqual({ people: [ana], guests: 1, typing: [] })
  })

  it('forgets people who left or went quiet', () => {
    say(ana, 's1', 'here', NOW)
    say(bo, 's2', 'here', NOW)
    say(ana, 's1', 'gone', NOW + 1)
    expect(hereNow(presence, me, NOW + 2).people).toEqual([bo])
    expect(hereNow(presence, me, NOW + AWAY + 1).people).toEqual([])
  })

  it('ignores signals that arrive out of order', () => {
    say(ana, 's1', 'gone', NOW + 5)
    expect(say(ana, 's1', 'here', NOW)).toBe(true) // gone removed it, so this is news
    say(bo, 's2', 'here', NOW + 5)
    expect(say(bo, 's2', 'here', NOW)).toBe(false)
  })

  it('shows typing until a message, or for a few seconds', () => {
    say(ana, 's1', 'typing', NOW)
    say(ana, 's1', 'here', NOW + 1)
    expect(hereNow(presence, me, NOW + 2).typing).toEqual([ana])
    expect(hereNow(presence, me, NOW + TYPING + 1).typing).toEqual([])

    say(ana, 's1', 'typing', NOW + 10)
    stopTyping(presence, ana)
    expect(hereNow(presence, me, NOW + 11).typing).toEqual([])
  })
})

describe('keeping your pass', () => {
  const room = openRoom(newRoomKey())
  const ana = person()

  beforeEach(() => localStorage.clear())

  it('brings it back for the same room and person', () => {
    const session = newSession()
    const pass = passFor(room, ana, session)
    savePass(room, ana.pubkey, session, pass, NOW)
    const back = loadPass(room, ana.pubkey, NOW)
    expect(back.session.pubkey).toBe(session.pubkey)
    expect(back.pass.id).toBe(pass.id)
    expect(loadPass(room, person().pubkey, NOW)).toBe(null)
    expect(loadPass(openRoom(newRoomKey()), ana.pubkey, NOW)).toBe(null)
  })

  it('renews it a day before it runs out', () => {
    const session = newSession()
    savePass(room, ana.pubkey, session, passFor(room, ana, session), NOW)
    expect(loadPass(room, ana.pubkey, NOW + (PASS_DAYS - 1) * 86400 + 1)).toBe(null)
  })
})
