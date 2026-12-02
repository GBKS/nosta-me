import { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent } from 'nostr-tools/pure'
import * as nip44 from 'nostr-tools/nip44'
import { bytesToHex, hexToBytes } from 'nostr-tools/utils'
import { soundIn } from '@/helpers/chat/soundboard.js'
import { throwIn } from '@/helpers/chat/throwing.js'

/*

Who's in the room right now, and who's typing.

These are little signals that only matter for a moment, so they go out as
an ephemeral kind: relays pass them on to whoever is listening and forget
them. Like everything in a room they're encrypted with the room key and
wrapped by it.

Signing a signal every half minute with your own key would mean a prompt
every time with a browser extension. Instead you sign one pass per room:
"this throwaway key speaks for me here, for a week". The throwaway key signs
the signals, and the pass rides along with each one so everyone can check
it. People who aren't logged in send signals without a pass and show up as
guests. The soundboard rides along too: a signal can say 'sound:airhorn',
and so do throws: 'throw:tomato:<pubkey>' (see throwing.js).

 */

export const SIGNAL_KIND = 28642 // the wrapper, signed by the room key
export const PING_KIND = 28643 // inside: signed by the throwaway key
export const PASS_KIND = 8645 // inside: signed by you, names the throwaway key

export const STATES = ['here', 'typing', 'gone']

const knownState = state => STATES.includes(state) || !!soundIn(state) || !!throwIn(state)

export const PASS_DAYS = 7
export const HEARTBEAT = 30 // seconds between "here"s while the room is open
export const AWAY = 75 // gone if nothing was heard for this long
export const TYPING = 6 // seconds a "typing" lasts

const roomTag = room => ['room', room.pubkey]

export function newSession() {
  const secret = generateSecretKey()
  return { secret, pubkey: getPublicKey(secret) }
}

export function passTemplate(room, sessionPubkey, now = Math.floor(Date.now() / 1000)) {
  return {
    kind: PASS_KIND,
    created_at: now,
    tags: [roomTag(room), ['expiration', String(now + PASS_DAYS * 86400)]],
    content: JSON.stringify({ session: sessionPubkey })
  }
}

function isValid(event) {
  try {
    return verifyEvent(event)
  } catch(error) {
    return false
  }
}

function inRoom(room, event) {
  return Array.isArray(event.tags) && event.tags.some(tag => tag[0] == 'room' && tag[1] == room.pubkey)
}

// The throwaway key a pass vouches for, or null if it doesn't hold up.
export function passSession(room, pass, now = Math.floor(Date.now() / 1000)) {
  if(!pass || typeof pass != 'object' || pass.kind != PASS_KIND || typeof pass.content != 'string') return null
  if(!inRoom(room, pass)) return null
  const expiration = pass.tags.find(tag => tag[0] == 'expiration')
  if(!expiration || !(Number(expiration[1]) > now) || Number(expiration[1]) - pass.created_at > PASS_DAYS * 86400) return null

  let session
  try {
    session = JSON.parse(pass.content).session
  } catch(error) {
    return null
  }
  if(typeof session != 'string' || !/^[0-9a-f]{64}$/.test(session)) return null
  if(!isValid(pass)) return null
  return session
}

// The wrapped signal to publish. `pass` is null for guests.
export function signalEvent(room, { session, pass = null, state = 'here' }, now = Math.floor(Date.now() / 1000)) {
  const ping = finalizeEvent({
    kind: PING_KIND,
    created_at: now,
    tags: [roomTag(room)],
    content: state
  }, session.secret)

  return finalizeEvent({
    kind: SIGNAL_KIND,
    created_at: now,
    tags: [],
    content: nip44.encrypt(JSON.stringify({ ping, pass }), room.conversationKey)
  }, room.secret)
}

// What a signal says: { who, guest, session, state, t }, or null if it's
// not believable. For a sound, state is 'sound' and `sound` its name; for a
// throw, state is 'throw' with `thing` and `target`. `who` is the person for
// a signal with a pass.
export function readSignal(room, outer, now = Math.floor(Date.now() / 1000)) {
  if(!outer || outer.kind != SIGNAL_KIND || outer.pubkey != room.pubkey) return null

  let body
  try {
    body = JSON.parse(nip44.decrypt(outer.content, room.conversationKey))
  } catch(error) {
    return null
  }
  if(!body || typeof body != 'object') return null

  const { ping, pass } = body
  if(!ping || typeof ping != 'object' || ping.kind != PING_KIND || !knownState(ping.content)) return null
  if(!inRoom(room, ping)) return null
  // Old signals mean nothing, and ones from the future are made up
  if(Math.abs(now - ping.created_at) > AWAY) return null
  if(!isValid(ping)) return null

  if(pass) {
    if(passSession(room, pass, now) != ping.pubkey) return null
    return withExtras({ who: pass.pubkey, guest: false, session: ping.pubkey, state: ping.content, t: ping.created_at })
  }

  return withExtras({ who: null, guest: true, session: ping.pubkey, state: ping.content, t: ping.created_at })
}

function withExtras(signal) {
  const sound = soundIn(signal.state)
  if(sound) return { ...signal, state: 'sound', sound }
  const thrown = throwIn(signal.state)
  if(thrown) return { ...signal, state: 'throw', ...thrown }
  return signal
}

// Everyone heard from lately, by throwaway key.
export function createPresence() {
  return new Map()
}

export function applySignal(presence, signal) {
  const old = presence.get(signal.session)
  if(old && old.t > signal.t) return false

  if(signal.state == 'gone') {
    return presence.delete(signal.session)
  }

  presence.set(signal.session, {
    who: signal.who,
    guest: signal.guest,
    t: signal.t,
    // A "here" heartbeat doesn't end typing; a message, "gone" or time does
    typing: signal.state == 'typing' ? signal.t : (old ? old.typing : 0)
  })
  return true
}

// Someone sent a message, so they're done typing.
export function stopTyping(presence, who) {
  for(const entry of presence.values()) {
    if(entry.who == who) entry.typing = 0
  }
}

// Who's here: { people: [pubkey], guests: n, typing: [pubkey] }, leaving
// out `me` (and anyone not heard from in a while).
export function hereNow(presence, me, now = Math.floor(Date.now() / 1000)) {
  const people = []
  const typing = []
  let guests = 0

  for(const [session, entry] of presence) {
    if(now - entry.t > AWAY) {
      presence.delete(session)
      continue
    }
    if(entry.guest) {
      guests++
      continue
    }
    if(entry.who == me) continue
    if(!people.includes(entry.who)) people.push(entry.who)
    if(entry.typing && now - entry.typing <= TYPING && !typing.includes(entry.who)) typing.push(entry.who)
  }

  return { people, guests, typing }
}

// Your pass for a room, kept so you sign it once a week, not every visit.
const PASS_STORAGE = 'chatPasses'

function readPasses() {
  try {
    const value = JSON.parse(localStorage.getItem(PASS_STORAGE) || '{}')
    return value && typeof value == 'object' ? value : {}
  } catch(error) {
    return {}
  }
}

export function loadPass(room, me, now = Math.floor(Date.now() / 1000)) {
  const saved = readPasses()[room.pubkey + ':' + me]
  if(!saved || typeof saved.secret != 'string' || !saved.pass || saved.pass.pubkey != me) return null

  let secret
  try {
    secret = hexToBytes(saved.secret)
  } catch(error) {
    return null
  }
  const pubkey = getPublicKey(secret)
  // A day of slack, so it isn't renewed in the middle of a chat
  if(passSession(room, saved.pass, now + 86400) != pubkey) return null
  return { session: { secret, pubkey }, pass: saved.pass }
}

export function savePass(room, me, session, pass, now = Math.floor(Date.now() / 1000)) {
  const passes = readPasses()
  // Drop the ones that have run out
  for(const [key, value] of Object.entries(passes)) {
    const expiration = value && value.pass && Array.isArray(value.pass.tags) && value.pass.tags.find(tag => tag[0] == 'expiration')
    if(!expiration || Number(expiration[1]) < now) delete passes[key]
  }
  passes[room.pubkey + ':' + me] = { secret: bytesToHex(session.secret), pass }
  try {
    localStorage.setItem(PASS_STORAGE, JSON.stringify(passes))
  } catch(error) {
    // Private mode or full; you'll just sign again next time
  }
}
