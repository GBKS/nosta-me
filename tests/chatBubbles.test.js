import { describe, it, expect } from 'vitest'
import { generateSecretKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom, messageTemplate, wrap, unwrap, LOOKS } from '@/helpers/chat/room.js'
import { createConversation, addInner } from '@/helpers/chat/conversation.js'

const NOW = 1_800_000_000
const room = openRoom(newRoomKey())
const ana = generateSecretKey()

describe('bubble looks', () => {
  it('ride along with the message', () => {
    const conversation = createConversation()
    const inner = unwrap(room, wrap(room, finalizeEvent(messageTemplate(room, 'hi', NOW, { look: 'neon' }), ana)))
    expect(addInner(conversation, inner, { now: NOW }).look).toBe('neon')
  })

  it('need no tag for the classic one', () => {
    expect(messageTemplate(room, 'hi', NOW, { look: 'classic' }).tags).toEqual([['room', room.pubkey]])
    expect(messageTemplate(room, 'hi', NOW).tags).toEqual([['room', room.pubkey]])
  })

  it('fall back to classic for looks we do not have', () => {
    expect(messageTemplate(room, 'hi', NOW, { look: 'glitter' }).tags.some(tag => tag[0] == 'look')).toBe(false)
    const conversation = createConversation()
    const odd = finalizeEvent({ ...messageTemplate(room, 'hi', NOW), tags: [['room', room.pubkey], ['look', 'glitter']] }, ana)
    expect(addInner(conversation, odd, { now: NOW }).look).toBe('classic')
  })

  it('has six, starting with classic', () => {
    expect(LOOKS).toHaveLength(6)
    expect(LOOKS[0]).toBe('classic')
  })
})
