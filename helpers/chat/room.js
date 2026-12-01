import { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent } from 'nostr-tools/pure'
import * as nip44 from 'nostr-tools/nip44'

/*

Private chat rooms, shared by link.

A room is a secret key. The link to a room carries that key after the #,
which browsers never send to a server, so having the link is being in the
room. Nothing else is needed to read along.

Everything said in a room is a normal Nostr event signed by the person who
said it (the "inner" event). It is never published as is: it gets encrypted
with the room key (NIP-44) and wrapped in an event of our own kind that the
room key signs. Relays only see that some room had activity, not who said
what. Members unwrap it, check the inner signature, and know who said it.

This is our own format, not a NIP. Other apps won't show these rooms.

 */

export const ROOM_KIND = 8642

// Relays that accepted our kind, returned it when asked, and passed live
// events along in a test on 2026-12-01.
export const ROOM_RELAYS = ['wss://nos.lol', 'wss://relay.ditto.pub', 'wss://nostr.mom', 'wss://offchain.pub', 'wss://relay.nostr.net']

// Kinds of inner events.
export const INNER = {
  MESSAGE: 9, // a chat message, text in content
  ABOUT: 41, // the room's name, as JSON in content
  PLAY: 8644 // what the room's player is playing, see playlist.js
}

export const MAX_TEXT = 2000
export const MAX_NAME = 60

const toBase64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function newRoomKey() {
  return generateSecretKey()
}

export function encodeRoomKey(secret) {
  return toBase64Url(secret)
}

// The room key from the text after # in a room link, or null.
export function decodeRoomKey(text) {
  if(typeof text != 'string') return null
  const value = text.replace(/^#/, '').trim()
  if(!/^[A-Za-z0-9_-]{43}$/.test(value)) return null

  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '=')
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0))
    return bytes.length == 32 ? bytes : null
  } catch(error) {
    return null
  }
}

// Everything needed to read and write in a room.
export function openRoom(secret) {
  const pubkey = getPublicKey(secret)
  return {
    secret,
    pubkey,
    code: encodeRoomKey(secret),
    conversationKey: nip44.getConversationKey(secret, pubkey)
  }
}

export function roomLink(room, origin) {
  return `${origin}/chat#${room.code}`
}

export function messageTemplate(room, text, now = Math.floor(Date.now() / 1000)) {
  return {
    kind: INNER.MESSAGE,
    created_at: now,
    tags: [['room', room.pubkey]],
    content: String(text).trim().slice(0, MAX_TEXT)
  }
}

export function aboutTemplate(room, { name }, now = Math.floor(Date.now() / 1000)) {
  return {
    kind: INNER.ABOUT,
    created_at: now,
    tags: [['room', room.pubkey]],
    content: JSON.stringify({ name: cleanName(name) })
  }
}

export function cleanName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
}

// The event to publish for a signed inner event.
export function wrap(room, inner) {
  return finalizeEvent({
    kind: ROOM_KIND,
    created_at: inner.created_at,
    tags: [],
    content: nip44.encrypt(JSON.stringify(inner), room.conversationKey)
  }, room.secret)
}

function isValid(event) {
  try {
    return verifyEvent(event)
  } catch(error) {
    return false
  }
}

// The inner event of a published room event, or null if it isn't one of
// this room's, can't be read, or wasn't signed properly. Inner events name
// their room, so one can't be copied into another room.
export function unwrap(room, outer) {
  if(!outer || outer.kind != ROOM_KIND || outer.pubkey != room.pubkey) return null

  let inner
  try {
    inner = JSON.parse(nip44.decrypt(outer.content, room.conversationKey))
  } catch(error) {
    return null
  }

  if(!inner || typeof inner != 'object' || !Array.isArray(inner.tags)) return null
  if(!Object.values(INNER).includes(inner.kind)) return null
  if(typeof inner.content != 'string') return null
  if(!inner.tags.some(tag => tag[0] == 'room' && tag[1] == room.pubkey)) return null
  if(!isValid(inner)) return null

  return inner
}

// The name in an about event, or ''.
export function nameOf(about) {
  try {
    return cleanName(JSON.parse(about.content).name)
  } catch(error) {
    return ''
  }
}
