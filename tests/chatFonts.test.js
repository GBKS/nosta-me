import { describe, it, expect } from 'vitest'
import { generateSecretKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom, messageTemplate, wrap, unwrap, FONTS } from '@/helpers/chat/room.js'
import { createConversation, addInner } from '@/helpers/chat/conversation.js'
import { wordsOf } from '@/helpers/chat/faces.js'

const NOW = 1_800_000_000
const room = openRoom(newRoomKey())
const ana = generateSecretKey()

describe('text styles', () => {
  it('ride along with the message', () => {
    const conversation = createConversation()
    const inner = unwrap(room, wrap(room, finalizeEvent(messageTemplate(room, 'hi', NOW, { font: 'wave', look: 'neon' }), ana)))
    const message = addInner(conversation, inner, { now: NOW })
    expect(message.font).toBe('wave')
    expect(message.look).toBe('neon')
  })

  it('need no tag for plain', () => {
    expect(messageTemplate(room, 'hi', NOW, { font: 'plain' }).tags).toEqual([['room', room.pubkey]])
    expect(messageTemplate(room, 'hi', NOW).tags).toEqual([['room', room.pubkey]])
  })

  it('fall back to plain for styles we do not have', () => {
    expect(messageTemplate(room, 'hi', NOW, { font: 'comic-sans' }).tags.some(tag => tag[0] == 'font')).toBe(false)
    const conversation = createConversation()
    const odd = finalizeEvent({ ...messageTemplate(room, 'hi', NOW), tags: [['room', room.pubkey], ['font', 'comic-sans']] }, ana)
    expect(addInner(conversation, odd, { now: NOW }).font).toBe('plain')
  })

  it('start with plain', () => {
    expect(FONTS[0]).toBe('plain')
    expect(new Set(FONTS).size).toBe(FONTS.length)
  })
})

describe('waving words', () => {
  it('keep spaces and split words into letters', () => {
    expect(wordsOf('hi  👋🏽 you')).toEqual([
      { letters: ['h', 'i'], start: 0 },
      { space: '  ' },
      { letters: ['👋🏽'], start: 2 },
      { space: ' ' },
      { letters: ['y', 'o', 'u'], start: 3 }
    ])
  })
})
