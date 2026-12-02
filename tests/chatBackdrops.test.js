import { describe, it, expect } from 'vitest'
import { generateSecretKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom, wrap, unwrap, INNER } from '@/helpers/chat/room.js'
import { createConversation, addInner } from '@/helpers/chat/conversation.js'
import { BACKDROPS, BACKDROP_NAMES, backdropNamed, backdropTemplate, readBackdrop, newerBackdrop } from '@/helpers/chat/backdrops.js'

const NOW = 1_800_000_000
const room = openRoom(newRoomKey())
const ana = generateSecretKey()
const bo = generateSecretKey()

const pick = (name, t = NOW, key = ana) => finalizeEvent(backdropTemplate(room, name, t), key)

describe('backdrops', () => {
  it('each have an emoji and a label, starting with the sky', () => {
    expect(BACKDROPS[0].name).toBe('sky')
    BACKDROPS.forEach(backdrop => expect(backdrop.emoji && backdrop.label).toBeTruthy())
    expect(new Set(BACKDROP_NAMES).size).toBe(BACKDROPS.length)
    expect(backdropNamed('ocean').label).toBe('Underwater')
    expect(backdropNamed('wallpaper').name).toBe('sky')
  })

  it('are picked for the room, through the wrapper', () => {
    const conversation = createConversation()
    const inner = unwrap(room, wrap(room, pick('space')))
    expect(inner.kind).toBe(INNER.BACKDROP)
    expect(addInner(conversation, inner, { now: NOW })).toBe('backdrop')
    expect(conversation.backdrop).toMatchObject({ name: 'space', t: NOW })
  })

  it('go by the latest pick, whatever order they arrive in', () => {
    const conversation = createConversation()
    addInner(conversation, pick('lava', NOW + 10, bo), { now: NOW })
    expect(addInner(conversation, pick('disco', NOW), { now: NOW })).toBe(null)
    expect(conversation.backdrop.name).toBe('lava')
    addInner(conversation, pick('sky', NOW + 20), { now: NOW })
    expect(conversation.backdrop.name).toBe('sky')
  })

  it('settle ties the same way for everyone', () => {
    const a = { id: 'a', t: NOW }
    const b = { id: 'b', t: NOW }
    expect(newerBackdrop(a, b)).toBe(a)
    expect(newerBackdrop(b, a)).toBe(a)
    expect(newerBackdrop(null, b)).toBe(b)
  })

  it('only the ones we have', () => {
    expect(readBackdrop(pick('wallpaper'))).toBe(null)
    expect(readBackdrop({ ...pick('sky'), content: 'nope' })).toBe(null)
    const conversation = createConversation()
    expect(addInner(conversation, pick('https://example.com/cat.png'), { now: NOW })).toBe(null)
    expect(conversation.backdrop).toBe(null)
  })

  it('are not messages', () => {
    const conversation = createConversation()
    addInner(conversation, pick('comic'), { now: NOW })
    expect(conversation.messages).toEqual([])
  })
})

describe('backdrop picks arriving twice', () => {
  it('count once, and stay out of what was said', () => {
    const conversation = createConversation()
    const inner = pick('candy')
    expect(addInner(conversation, inner, { now: NOW })).toBe('backdrop')
    expect(addInner(conversation, { ...inner }, { now: NOW })).toBe(null)
    expect(conversation.ids.size).toBe(0)
  })
})
