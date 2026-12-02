import { INNER } from '@/helpers/chat/room.js'

/*

What's behind a room's messages. Anyone in the room can change it, for
everyone: the latest pick wins, like what's playing on the room's TV. The
pick is an inner event of its own (INNER.BACKDROP) with the backdrop's name.

The backdrops are drawn with CSS (see ChatBackdrop), so nothing loads from
anywhere else. 'sky' is the sky that follows the time of day.

 */

export const BACKDROPS = [
  { name: 'sky', emoji: '🌤️', label: 'Sky' },
  { name: 'sunset', emoji: '🌇', label: 'Retro sunset' },
  { name: 'space', emoji: '🪐', label: 'Deep space' },
  { name: 'ocean', emoji: '🐠', label: 'Underwater' },
  { name: 'comic', emoji: '💥', label: 'Comic' },
  { name: 'candy', emoji: '🍬', label: 'Candy' },
  { name: 'lava', emoji: '🫠', label: 'Lava lamp' },
  { name: 'disco', emoji: '🪩', label: 'Disco' }
]

export const BACKDROP_NAMES = BACKDROPS.map(backdrop => backdrop.name)

export function backdropNamed(name) {
  return BACKDROPS.find(backdrop => backdrop.name == name) || BACKDROPS[0]
}

export function backdropTemplate(room, name, now = Math.floor(Date.now() / 1000)) {
  return {
    kind: INNER.BACKDROP,
    created_at: now,
    tags: [['room', room.pubkey]],
    content: JSON.stringify({ backdrop: name })
  }
}

// { id, pubkey, t, name } from a signed pick, or null if it's not one we have
export function readBackdrop(inner) {
  let content
  try {
    content = JSON.parse(inner.content)
  } catch(error) {
    return null
  }
  if(!content || typeof content != 'object' || !BACKDROP_NAMES.includes(content.backdrop)) return null
  return { id: inner.id, pubkey: inner.pubkey, t: inner.created_at, name: content.backdrop }
}

// The newer of two picks (the later one; on a tie, the one with the lower id)
export function newerBackdrop(a, b) {
  if(!a) return b
  if(!b) return a
  if(a.t != b.t) return a.t > b.t ? a : b
  return a.id <= b.id ? a : b
}
