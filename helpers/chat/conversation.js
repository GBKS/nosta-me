import { INNER, REACTIONS, MAX_SIZE, ANIMALS, SNAIL_DELAY, LOOKS, FONTS, nameOf, expirationOf } from '@/helpers/chat/room.js'
import { greetingOf } from '@/helpers/gm/greetings.js'
import { videoIdIn, readPlay } from '@/helpers/chat/playlist.js'
import { readBackdrop, newerBackdrop } from '@/helpers/chat/backdrops.js'

/*

What has been said in a room, in order, and how it is shown.

Messages from the same person in a row form one group of bubbles. A gm or gn
gets its own block: a sun (or moon) rising, and every gm (or gn) right after
it piles into the same sunrise instead of starting a new one.

Messages can come by animal; one that comes by snail is on its way for a
minute before anyone sees it (see `arrived`). Reactions hang off the
message they're for. TNT messages (with an
expiration) are gone once their time is up, reactions and all.

 */

const GROUP_GAP = 5 * 60
const RISE_GAP = 3 * 3600

export function createConversation() {
  return { messages: [], ids: new Set(), about: null, plays: [], reactions: new Map(), backdrop: null }
}

// The gm or gn a message says, or null.
export function greetingIn(text) {
  return greetingOf({ kind: 1, tags: [], content: text })
}

// Adds an inner event. Returns the message it became, 'about' for a
// room name, 'play' for the player, { reaction } for a reaction, or null if it was already there or isn't something we show.
export function addInner(conversation, inner, { pending = false, now = Math.floor(Date.now() / 1000) } = {}) {
  if(conversation.ids.has(inner.id)) return null

  if(inner.kind == INNER.REACTION) {
    const reaction = readReaction(inner)
    if(!reaction) return null
    conversation.ids.add(inner.id)
    if(!conversation.reactions.has(reaction.target)) conversation.reactions.set(reaction.target, new Map())
    const forMessage = conversation.reactions.get(reaction.target)
    const key = reaction.pubkey + reaction.emoji
    const old = forMessage.get(key)
    // One of each emoji per person; a bigger one replaces a smaller one
    if(old && old.size >= reaction.size) return null
    forMessage.set(key, old ? { ...reaction, t: old.t } : reaction)
    return { reaction }
  }

  if(inner.kind == INNER.ABOUT) {
    if(conversation.about && conversation.about.created_at >= inner.created_at) return null
    if(!nameOf(inner)) return null
    conversation.ids.add(inner.id)
    conversation.about = inner
    return 'about'
  }

  if(inner.kind == INNER.BACKDROP) {
    const backdrop = readBackdrop(inner)
    if(!backdrop) return null
    // Not kept in `ids`: only the latest pick matters, and the same pick
    // again is never newer than itself
    if(newerBackdrop(conversation.backdrop, backdrop) != backdrop) return null
    conversation.backdrop = backdrop
    return 'backdrop'
  }

  if(inner.kind == INNER.PLAY) {
    const play = readPlay(inner)
    if(!play) return null
    conversation.ids.add(inner.id)
    conversation.plays.push(play)
    return 'play'
  }

  if(inner.kind != INNER.MESSAGE || !inner.content.trim()) return null
  const expires = expirationOf(inner)
  if(expires && expires <= now) return null

  conversation.ids.add(inner.id)
  const message = {
    id: inner.id,
    pubkey: inner.pubkey,
    t: inner.created_at,
    text: inner.content.trim(),
    greeting: greetingIn(inner.content),
    video: videoIdIn(inner.content),
    expires,
    by: animalOf(inner),
    look: lookOf(inner),
    font: fontOf(inner),
    pending
  }

  // Usually the newest, so look from the end
  const list = conversation.messages
  let i = list.length
  while(i > 0 && (list[i - 1].t > message.t || (list[i - 1].t == message.t && list[i - 1].id > message.id))) i--
  list.splice(i, 0, message)

  return message
}

// How the bubble looks: one of LOOKS, 'classic' if it says nothing we know.
function lookOf(inner) {
  const tag = inner.tags.find(tag => tag[0] == 'look')
  return tag && LOOKS.includes(tag[1]) ? tag[1] : 'classic'
}

// How the words are written: one of FONTS, 'plain' if it says nothing we know.
function fontOf(inner) {
  const tag = inner.tags.find(tag => tag[0] == 'font')
  return tag && FONTS.includes(tag[1]) ? tag[1] : 'plain'
}

function animalOf(inner) {
  const tag = inner.tags.find(tag => tag[0] == 'by')
  return tag && ANIMALS.includes(tag[1]) ? tag[1] : null
}

// When a message gets there: later for a snail.
export function arrivalOf(message) {
  return message.by == 'snail' ? message.t + SNAIL_DELAY : message.t
}

// The messages that have got there by `now`, and the ones still on the way.
export function arrived(messages, now = Math.floor(Date.now() / 1000)) {
  const here = []
  const coming = []
  for(const message of messages) {
    if(arrivalOf(message) <= now) here.push(message)
    else coming.push(message)
  }
  return { here, coming }
}

export function removeMessage(conversation, id) {
  const i = conversation.messages.findIndex(message => message.id == id)
  if(i != -1) conversation.messages.splice(i, 1)
  conversation.ids.delete(id)
  conversation.reactions.delete(id)
}

// Takes out the TNT whose time is up. Returns what blew up. They stay in
// `ids`, so they don't come back.
export function explode(conversation, now = Math.floor(Date.now() / 1000)) {
  const gone = conversation.messages.filter(message => message.expires && message.expires <= now)
  if(!gone.length) return gone
  conversation.messages = conversation.messages.filter(message => !gone.includes(message))
  gone.forEach(message => conversation.reactions.delete(message.id))
  return gone
}

function readReaction(inner) {
  if(!REACTIONS.includes(inner.content)) return null
  const target = inner.tags.find(tag => tag[0] == 'e')
  if(!target || !/^[0-9a-f]{64}$/.test(target[1])) return null
  const sizeTag = inner.tags.find(tag => tag[0] == 'size')
  const size = sizeTag ? parseInt(sizeTag[1], 10) : 1
  if(!(size >= 1 && size <= MAX_SIZE)) return null
  return { id: inner.id, pubkey: inner.pubkey, target: target[1], emoji: inner.content, size, t: inner.created_at }
}

// The reactions on a message, one entry per emoji, in the order they came:
// { emoji, count, size (the biggest), people, mine }.
export function reactionsOf(conversation, id, me) {
  const forMessage = conversation.reactions.get(id)
  if(!forMessage) return []
  const byEmoji = new Map()
  const all = [...forMessage.values()].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1))
  for(const reaction of all) {
    const entry = byEmoji.get(reaction.emoji) || { emoji: reaction.emoji, count: 0, size: 1, people: [], mine: false }
    entry.count++
    entry.size = Math.max(entry.size, reaction.size)
    entry.people.push(reaction.pubkey)
    if(reaction.pubkey == me) entry.mine = true
    byEmoji.set(reaction.emoji, entry)
  }
  return [...byEmoji.values()]
}

// The messages as blocks to show: { type: 'group', pubkey, messages } or
// { type: 'rise', greeting, messages, people }.
export function blocksOf(messages) {
  const blocks = []

  for(const message of messages) {
    const last = blocks[blocks.length - 1]
    const lastMessage = last && last.messages[last.messages.length - 1]

    if(message.greeting) {
      if(last && last.type == 'rise' && last.greeting == message.greeting && message.t - last.messages[0].t < RISE_GAP) {
        last.messages.push(message)
        if(!last.people.includes(message.pubkey)) last.people.push(message.pubkey)
      } else {
        blocks.push({ type: 'rise', key: message.id, greeting: message.greeting, messages: [message], people: [message.pubkey] })
      }
      continue
    }

    if(last && last.type == 'group' && last.pubkey == message.pubkey && message.t - lastMessage.t < GROUP_GAP) {
      last.messages.push(message)
    } else {
      blocks.push({ type: 'group', key: message.id, pubkey: message.pubkey, messages: [message] })
    }
  }

  return blocks
}
