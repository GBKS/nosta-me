import { describe, it, expect } from 'vitest'
import { generateSecretKey, finalizeEvent, getPublicKey } from 'nostr-tools/pure'
import { newRoomKey, openRoom } from '@/helpers/chat/room.js'
import { newSession, passTemplate, signalEvent, readSignal, createPresence, applySignal, hereNow } from '@/helpers/chat/presence.js'
import { SOUNDS, SOUND_NAMES, soundState, soundIn, soundNamed, createLimiter } from '@/helpers/chat/soundboard.js'

const NOW = 1_800_000_000

describe('the soundboard', () => {
  it('has eight sounds with an emoji, a label and a word each', () => {
    expect(SOUNDS).toHaveLength(8)
    SOUNDS.forEach(sound => expect(sound.emoji && sound.label && sound.word).toBeTruthy())
    expect(new Set(SOUND_NAMES).size).toBe(8)
  })

  it('names sounds in signals', () => {
    expect(soundIn(soundState('airhorn'))).toBe('airhorn')
    expect(soundIn('sound:explode-the-world')).toBe(null)
    expect(soundIn('here')).toBe(null)
    expect(soundNamed('kiss').emoji).toBe('💋')
  })

  it('lets each person play one sound per cooldown', () => {
    const allowed = createLimiter(1000)
    expect(allowed('ana', 0)).toBe(true)
    expect(allowed('ana', 500)).toBe(false)
    expect(allowed('bo', 500)).toBe(true)
    expect(allowed('ana', 1000)).toBe(true)
  })
})

describe('sounds as signals', () => {
  const room = openRoom(newRoomKey())
  const ana = generateSecretKey()
  const session = newSession()
  const pass = finalizeEvent(passTemplate(room, session.pubkey, NOW), ana)

  it('go out with a pass and come back as a sound from someone', () => {
    const signal = readSignal(room, signalEvent(room, { session, pass, state: soundState('tada') }, NOW), NOW)
    expect(signal).toMatchObject({ who: getPublicKey(ana), state: 'sound', sound: 'tada' })
  })

  it('turn down sounds the board does not have', () => {
    expect(readSignal(room, signalEvent(room, { session, pass, state: 'sound:fart' }, NOW), NOW)).toBe(null)
  })

  it('count as being here', () => {
    const presence = createPresence()
    applySignal(presence, readSignal(room, signalEvent(room, { session, pass, state: soundState('boing') }, NOW), NOW))
    expect(hereNow(presence, null, NOW).people).toEqual([getPublicKey(ana)])
  })
})
