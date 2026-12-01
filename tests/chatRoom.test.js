import { describe, it, expect, beforeEach } from 'vitest'
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure'
import { ROOM_KIND, INNER, newRoomKey, encodeRoomKey, decodeRoomKey, openRoom, roomLink, messageTemplate, aboutTemplate, wrap, unwrap, nameOf } from '@/helpers/chat/room.js'
import { createConversation, addInner, removeMessage, blocksOf, greetingIn } from '@/helpers/chat/conversation.js'
import { listRooms, rememberRoom, forgetRoom, setReturnRoom, takeReturnRoom } from '@/helpers/chat/rooms.js'

const ALICE = generateSecretKey()
const BOB = generateSecretKey()

const said = (room, key, text, t = 1000) => finalizeEvent(messageTemplate(room, text, t), key)

describe('room keys and links', () => {
  it('round-trips a room key through the link', () => {
    const key = newRoomKey()
    const code = encodeRoomKey(key)
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(decodeRoomKey('#' + code)).toEqual(key)
  })

  it('rejects anything that is not a room key', () => {
    expect(decodeRoomKey('')).toBeNull()
    expect(decodeRoomKey('#hello')).toBeNull()
    expect(decodeRoomKey(null)).toBeNull()
    expect(decodeRoomKey('a'.repeat(44))).toBeNull()
  })

  it('puts the key after the #, so it never reaches a server', () => {
    const room = openRoom(newRoomKey())
    const link = roomLink(room, 'https://nosta.me')
    expect(new URL(link).pathname).toBe('/chat')
    expect(new URL(link).hash).toBe('#' + room.code)
  })
})

describe('wrapping and unwrapping', () => {
  const room = openRoom(newRoomKey())

  it('hides who said what from relays', () => {
    const inner = said(room, ALICE, 'hello there')
    const outer = wrap(room, inner)
    expect(outer.kind).toBe(ROOM_KIND)
    expect(outer.pubkey).toBe(room.pubkey)
    expect(outer.tags).toEqual([])
    expect(outer.content).not.toContain('hello')
    expect(outer.content).not.toContain(getPublicKey(ALICE))
  })

  it('gives members back the signed message', () => {
    const inner = said(room, ALICE, 'hello there')
    expect(unwrap(room, wrap(room, inner))).toEqual(inner)
  })

  it("can't be read with another room's key", () => {
    const other = openRoom(newRoomKey())
    expect(unwrap(other, wrap(room, said(room, ALICE, 'hi')))).toBeNull()
  })

  it("refuses a message copied from another room", () => {
    const other = openRoom(newRoomKey())
    const copied = said(other, ALICE, 'meant for the other room')
    expect(unwrap(room, wrap(room, copied))).toBeNull()
  })

  it('refuses a message whose signature does not match', () => {
    const inner = { ...said(room, ALICE, 'hi'), content: 'changed' }
    expect(unwrap(room, wrap(room, inner))).toBeNull()
  })

  it('refuses events of other kinds or from other keys', () => {
    const outer = wrap(room, said(room, ALICE, 'hi'))
    expect(unwrap(room, { ...outer, kind: 1 })).toBeNull()
    expect(unwrap(room, { ...outer, pubkey: getPublicKey(BOB) })).toBeNull()
    expect(unwrap(room, { ...outer, content: 'garbage' })).toBeNull()
  })

  it('refuses inner kinds the room does not know', () => {
    const inner = finalizeEvent({ kind: 1, created_at: 1, tags: [['room', room.pubkey]], content: 'hi' }, ALICE)
    expect(unwrap(room, wrap(room, inner))).toBeNull()
  })

  it('keeps the room name short and tidy', () => {
    const about = finalizeEvent(aboutTemplate(room, { name: '  Friday   night ' + 'x'.repeat(100) }), ALICE)
    expect(about.kind).toBe(INNER.ABOUT)
    expect(nameOf(about)).toBe(('Friday night ' + 'x'.repeat(100)).slice(0, 60))
  })
})

describe('conversation', () => {
  const room = openRoom(newRoomKey())

  it('keeps messages in order and drops repeats', () => {
    const conversation = createConversation()
    const late = said(room, ALICE, 'second', 2000)
    const early = said(room, BOB, 'first', 1000)
    addInner(conversation, late)
    addInner(conversation, early)
    expect(addInner(conversation, late)).toBeNull()
    expect(conversation.messages.map(m => m.text)).toEqual(['first', 'second'])
  })

  it('keeps the newest room name', () => {
    const conversation = createConversation()
    addInner(conversation, finalizeEvent(aboutTemplate(room, { name: 'New' }, 20), ALICE))
    addInner(conversation, finalizeEvent(aboutTemplate(room, { name: 'Old' }, 10), ALICE))
    expect(nameOf(conversation.about)).toBe('New')
  })

  it('takes back a message', () => {
    const conversation = createConversation()
    const message = addInner(conversation, said(room, ALICE, 'oops'), { pending: true })
    expect(message.pending).toBe(true)
    removeMessage(conversation, message.id)
    expect(conversation.messages).toEqual([])
    expect(addInner(conversation, said(room, ALICE, 'oops'))).not.toBeNull()
  })

  it('recognises gm and gn', () => {
    expect(greetingIn('gm')).toBe('gm')
    expect(greetingIn('GM friends ☀️')).toBe('gm')
    expect(greetingIn('gn')).toBe('gn')
    expect(greetingIn('what is gm anyway, a long question about it')).toBeNull()
  })

  it('groups bubbles by person and piles gm into one sunrise', () => {
    const conversation = createConversation()
    const alice = getPublicKey(ALICE)
    const bob = getPublicKey(BOB)
    addInner(conversation, said(room, ALICE, 'gm', 100))
    addInner(conversation, said(room, BOB, 'gm!', 110))
    addInner(conversation, said(room, ALICE, 'gm again', 120))
    addInner(conversation, said(room, ALICE, 'coffee?', 130))
    addInner(conversation, said(room, ALICE, 'anyone', 140))
    addInner(conversation, said(room, BOB, 'yes', 150))
    addInner(conversation, said(room, BOB, 'gn', 160))

    const blocks = blocksOf(conversation.messages)
    expect(blocks.map(b => b.type)).toEqual(['rise', 'group', 'group', 'rise'])
    expect(blocks[0].people).toEqual([alice, bob])
    expect(blocks[0].messages).toHaveLength(3)
    expect(blocks[1].messages.map(m => m.text)).toEqual(['coffee?', 'anyone'])
    expect(blocks[3].greeting).toBe('gn')
  })

  it('starts a new group after a pause', () => {
    const conversation = createConversation()
    addInner(conversation, said(room, ALICE, 'one', 0))
    addInner(conversation, said(room, ALICE, 'two', 600))
    expect(blocksOf(conversation.messages)).toHaveLength(2)
  })
})

describe('remembered rooms', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('lists the most recently opened room first', () => {
    rememberRoom('a', 'First', 1)
    rememberRoom('b', 'Second', 2)
    rememberRoom('a', '', 3)
    expect(listRooms()).toEqual([
      { code: 'a', name: 'First', opened: 3 },
      { code: 'b', name: 'Second', opened: 2 }
    ])
    forgetRoom('a')
    expect(listRooms().map(room => room.code)).toEqual(['b'])
  })

  it('survives broken storage', () => {
    localStorage.setItem('chatRooms', '{nope')
    expect(listRooms()).toEqual([])
  })

  it('hands the room back once after logging in', () => {
    setReturnRoom('abc')
    expect(takeReturnRoom()).toBe('abc')
    expect(takeReturnRoom()).toBeNull()
  })
})
