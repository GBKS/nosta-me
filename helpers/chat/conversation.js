import { INNER, nameOf } from '@/helpers/chat/room.js'
import { greetingOf } from '@/helpers/gm/greetings.js'
import { videoIdIn, readPlay } from '@/helpers/chat/playlist.js'

/*

What has been said in a room, in order, and how it is shown.

Messages from the same person in a row form one group of bubbles. A gm or gn
gets its own block: a sun (or moon) rising, and every gm (or gn) right after
it piles into the same sunrise instead of starting a new one.

 */

const GROUP_GAP = 5 * 60
const RISE_GAP = 3 * 3600

export function createConversation() {
  return { messages: [], ids: new Set(), about: null, plays: [] }
}

// The gm or gn a message says, or null.
export function greetingIn(text) {
  return greetingOf({ kind: 1, tags: [], content: text })
}

// Adds an inner event. Returns the message it became, 'about' for a
// room name, 'play' for the player, or null if it was already there or isn't something we show.
export function addInner(conversation, inner, { pending = false } = {}) {
  if(conversation.ids.has(inner.id)) return null

  if(inner.kind == INNER.ABOUT) {
    if(conversation.about && conversation.about.created_at >= inner.created_at) return null
    if(!nameOf(inner)) return null
    conversation.ids.add(inner.id)
    conversation.about = inner
    return 'about'
  }

  if(inner.kind == INNER.PLAY) {
    const play = readPlay(inner)
    if(!play) return null
    conversation.ids.add(inner.id)
    conversation.plays.push(play)
    return 'play'
  }

  if(inner.kind != INNER.MESSAGE || !inner.content.trim()) return null

  conversation.ids.add(inner.id)
  const message = {
    id: inner.id,
    pubkey: inner.pubkey,
    t: inner.created_at,
    text: inner.content.trim(),
    greeting: greetingIn(inner.content),
    video: videoIdIn(inner.content),
    pending
  }

  // Usually the newest, so look from the end
  const list = conversation.messages
  let i = list.length
  while(i > 0 && (list[i - 1].t > message.t || (list[i - 1].t == message.t && list[i - 1].id > message.id))) i--
  list.splice(i, 0, message)

  return message
}

export function removeMessage(conversation, id) {
  const i = conversation.messages.findIndex(message => message.id == id)
  if(i != -1) conversation.messages.splice(i, 1)
  conversation.ids.delete(id)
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
