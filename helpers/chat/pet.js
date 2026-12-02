/*

Every room has a pet. It hatches from an egg once the room gets talking,
grows as people say things and react, sleeps when the room is quiet (or at
night) and sulks when nobody has said anything for days.

Nothing about the pet is stored or sent. What it looks like and its name come
from the room's key, so everyone in the room sees the same pet. How big it
is and how it feels come from the room's history, which everyone has too.

 */

// Messages and reactions it takes to reach each stage
export const STAGES = [
  { name: 'egg', from: 0 },
  { name: 'baby', from: 3 },
  { name: 'kid', from: 25 },
  { name: 'grown', from: 100 }
]

export const SHAPES = ['blob', 'round', 'tall']
export const EXTRAS = ['ears', 'horns', 'antenna', 'sprout', 'bow']

const FIRST = ['Mo', 'Pi', 'Bo', 'Ku', 'Lu', 'Zi', 'Fi', 'No', 'Ta', 'Ru', 'Bi', 'Ni', 'Ko', 'Mi', 'Pu', 'Yu']
const SECOND = ['chi', 'xie', 'bble', 'ki', 'nu', 'zz', 'mo', 'do', 'ffy', 'ro', 'mba', 'bo', 'tsu', 'ppy', 'mi', 'lu']

const nibble = (hex, i) => parseInt(hex[i], 16)

// What the room's pet looks like and what it's called, from the room's
// public key (64 hex characters).
export function petOf(roomPubkey) {
  const hex = /^[0-9a-f]{64}$/.test(roomPubkey) ? roomPubkey : '0'.repeat(64)
  return {
    name: FIRST[nibble(hex, 0)] + SECOND[nibble(hex, 1)],
    hue: parseInt(hex.slice(2, 5), 16) % 360,
    shape: SHAPES[nibble(hex, 5) % SHAPES.length],
    extra: EXTRAS[nibble(hex, 6) % EXTRAS.length],
    spots: nibble(hex, 7) % 2 == 0
  }
}

// How much it has been fed: everything said and reacted in the room (TNT
// that blew up still counts; it was eaten).
export function foodOf(conversation) {
  return conversation.ids.size - conversation.plays.length - (conversation.about ? 1 : 0)
}

export function stageOf(food) {
  let stage = STAGES[0]
  for(const candidate of STAGES) if(food >= candidate.from) stage = candidate
  return stage.name
}

// How many more until it hatches, or 0 once it has
export function untilHatched(food) {
  return Math.max(0, STAGES[1].from - food)
}

// When anything was last said or reacted in the room, or 0
export function lastFed(conversation) {
  let last = 0
  for(const message of conversation.messages) if(message.t > last) last = message.t
  for(const forMessage of conversation.reactions.values()) {
    for(const reaction of forMessage.values()) if(reaction.t > last) last = reaction.t
  }
  return last
}

// 'party', 'happy', 'calm', 'sleepy' or 'sulky'
export function moodOf({ last, recent = 0, night = false, now = Math.floor(Date.now() / 1000) }) {
  if(recent >= 6) return 'party'
  const quiet = last ? now - last : Infinity
  if(quiet < 3600) return 'happy'
  if(quiet >= 3 * 86400) return 'sulky'
  if(quiet < 8 * 3600 && !night) return 'calm'
  return 'sleepy'
}

// How many messages were said in the last ten minutes
export function recentOf(messages, now = Math.floor(Date.now() / 1000)) {
  let count = 0
  for(let i = messages.length - 1; i >= 0 && now - messages[i].t < 600; i--) count++
  return count
}

const LINES = {
  egg: ['*wobble wobble*', '*tap tap tap*', 'Something is moving in there…'],
  party: ['PARTY!!', 'So much talking. So much food!', 'Wheee!'],
  happy: ['Yum, words!', 'Best room ever.', 'Keep talking, it feeds me.'],
  calm: ['It got quiet in here.', 'Say something? I’m peckish.', 'Hi!'],
  sleepy: ['zzz…', '*snore*', 'Five more minutes…'],
  sulky: ['Nobody talks to me anymore…', 'It’s been days.', 'Hmph.']
}

// Something it says when you poke it
export function lineOf({ name, stage, mood, food }, random = Math.random) {
  if(stage == 'egg') {
    const left = untilHatched(food)
    if(random() < 0.5) return `${left} more message${left == 1 ? '' : 's'} and ${name} hatches!`
    return LINES.egg[Math.floor(random() * LINES.egg.length)]
  }
  if(random() < 0.25 && mood != 'sleepy') return `I’m ${name}!`
  const lines = LINES[mood] || LINES.calm
  return lines[Math.floor(random() * lines.length)]
}
