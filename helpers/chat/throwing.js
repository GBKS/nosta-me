/*

Throwing things at people in the room: tap someone's face and lob a tomato
(or a heart) at them. Everyone here sees it fly and land; the person it's
thrown at gets it right on their screen.

Throws go out like the soundboard's sounds, as live signals (see
presence.js) that are seen once and never stored. A signal says
'throw:tomato:<pubkey>'. Only people with a pass can throw, and only at
people with a pass, because guests have no face to aim at.

 */

export const THINGS = [
  { name: 'tomato', emoji: '🍅', label: 'Tomato', splat: '#e2462c', word: 'SPLAT!' },
  { name: 'pie', emoji: '🥧', label: 'Pie', splat: '#fff1cf', word: 'SPLOOSH!' },
  { name: 'snowball', emoji: '❄️', label: 'Snowball', splat: '#f4fbff', word: 'POOF!' },
  { name: 'heart', emoji: '💖', label: 'Heart', bits: ['💖', '💕', '💗'], word: 'aww!' },
  { name: 'confetti', emoji: '🎊', label: 'Confetti', bits: ['🎉', '✨', '🎊', '⭐'], word: 'WOO!' }
]

export const THING_NAMES = THINGS.map(thing => thing.name)

export function thingNamed(name) {
  return THINGS.find(thing => thing.name == name) || null
}

export function throwState(name, target) {
  return 'throw:' + name + ':' + target
}

// { thing, target } from a signal's state, or null
export function throwIn(state) {
  if(typeof state != 'string') return null
  const match = /^throw:([a-z]+):([0-9a-f]{64})$/.exec(state)
  if(!match || !THING_NAMES.includes(match[1])) return null
  return { thing: match[1], target: match[2] }
}
