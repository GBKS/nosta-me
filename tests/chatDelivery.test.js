import { describe, it, expect } from 'vitest'
import { generateSecretKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom, messageTemplate, wrap, unwrap, expirationOf, SNAIL_DELAY } from '@/helpers/chat/room.js'
import { createConversation, addInner, arrived, arrivalOf } from '@/helpers/chat/conversation.js'

const NOW = 1_800_000_000
const room = openRoom(newRoomKey())
const ana = generateSecretKey()

const said = (text, options, t = NOW) => finalizeEvent(messageTemplate(room, text, t, options), ana)

describe('delivery animals', () => {
  it('ride along with the message', () => {
    const conversation = createConversation()
    const inner = unwrap(room, wrap(room, said('coo', { by: 'pigeon' })))
    expect(addInner(conversation, inner, { now: NOW }).by).toBe('pigeon')
  })

  it('only the ones we have', () => {
    expect(said('x', { by: 'eagle' }).tags.some(tag => tag[0] == 'by')).toBe(false)
    const conversation = createConversation()
    const sneaky = finalizeEvent({ ...messageTemplate(room, 'x', NOW), tags: [['room', room.pubkey], ['by', 'eagle']] }, ana)
    expect(addInner(conversation, sneaky, { now: NOW }).by).toBe(null)
  })

  it('make a snail take its time', () => {
    const conversation = createConversation()
    addInner(conversation, said('slow', { by: 'snail' }), { now: NOW })
    addInner(conversation, said('fast', {}, NOW + 1), { now: NOW })
    const [slow] = conversation.messages
    expect(arrivalOf(slow)).toBe(NOW + SNAIL_DELAY)

    let { here, coming } = arrived(conversation.messages, NOW + 10)
    expect(here.map(message => message.text)).toEqual(['fast'])
    expect(coming.map(message => message.text)).toEqual(['slow'])

    ;({ here, coming } = arrived(conversation.messages, NOW + SNAIL_DELAY))
    // Once there it's in its place by when it was sent
    expect(here.map(message => message.text)).toEqual(['slow', 'fast'])
    expect(coming).toEqual([])
  })

  it('start a snail\'s fuse once it gets there', () => {
    expect(expirationOf(said('boom', { by: 'snail', fuse: 30 }))).toBe(NOW + SNAIL_DELAY + 30)
    expect(expirationOf(said('boom', { by: 'pigeon', fuse: 30 }))).toBe(NOW + 30)
  })
})
