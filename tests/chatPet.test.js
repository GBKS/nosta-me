import { describe, it, expect } from 'vitest'
import { generateSecretKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom, messageTemplate, reactionTemplate } from '@/helpers/chat/room.js'
import { createConversation, addInner, explode } from '@/helpers/chat/conversation.js'
import { playTemplate } from '@/helpers/chat/playlist.js'
import { petOf, foodOf, stageOf, untilHatched, lastFed, moodOf, recentOf, lineOf, SHAPES, EXTRAS } from '@/helpers/chat/pet.js'

const NOW = 1_800_000_000
const room = openRoom(newRoomKey())
const ana = generateSecretKey()

const said = (text, t = NOW, options) => finalizeEvent(messageTemplate(room, text, t, options), ana)

describe('the room pet', () => {
  it('looks the same for everyone in a room', () => {
    expect(petOf(room.pubkey)).toEqual(petOf(room.pubkey))
    const pet = petOf(room.pubkey)
    expect(pet.name).toMatch(/^[A-Z][a-z]+$/)
    expect(SHAPES).toContain(pet.shape)
    expect(EXTRAS).toContain(pet.extra)
    expect(pet.hue).toBeGreaterThanOrEqual(0)
    expect(pet.hue).toBeLessThan(360)
  })

  it('differs between rooms', () => {
    const pets = new Set()
    for(let i = 0; i < 20; i++) pets.add(JSON.stringify(petOf(openRoom(newRoomKey()).pubkey)))
    expect(pets.size).toBeGreaterThan(15)
  })

  it('copes with a bad key', () => {
    expect(petOf('nope').name).toBeTruthy()
  })

  it('eats messages and reactions, but not the name or the playlist', () => {
    const conversation = createConversation()
    const first = said('hello', NOW - 100)
    addInner(conversation, first, { now: NOW })
    addInner(conversation, said('there', NOW - 90), { now: NOW })
    addInner(conversation, finalizeEvent(reactionTemplate(room, { id: first.id, pubkey: first.pubkey }, '🔥', 1), ana), { now: NOW })
    addInner(conversation, finalizeEvent(playTemplate(room, {}), ana), { now: NOW })
    expect(foodOf(conversation)).toBe(3)
  })

  it('keeps what it ate when TNT blows up', () => {
    const conversation = createConversation()
    addInner(conversation, said('boom', NOW, { fuse: 30 }), { now: NOW })
    explode(conversation, NOW + 31)
    expect(conversation.messages).toEqual([])
    expect(foodOf(conversation)).toBe(1)
  })

  it('hatches and grows', () => {
    expect(stageOf(0)).toBe('egg')
    expect(untilHatched(1)).toBe(2)
    expect(stageOf(3)).toBe('baby')
    expect(untilHatched(3)).toBe(0)
    expect(stageOf(24)).toBe('baby')
    expect(stageOf(25)).toBe('kid')
    expect(stageOf(500)).toBe('grown')
  })

  it('knows when it was last fed', () => {
    const conversation = createConversation()
    expect(lastFed(conversation)).toBe(0)
    const first = said('hi', NOW - 500)
    addInner(conversation, first, { now: NOW })
    expect(lastFed(conversation)).toBe(NOW - 500)
    addInner(conversation, finalizeEvent({ ...reactionTemplate(room, { id: first.id, pubkey: first.pubkey }, '❤️', 1), created_at: NOW - 20 }, ana), { now: NOW })
    expect(lastFed(conversation)).toBe(NOW - 20)
  })

  it('feels how the room is going', () => {
    expect(moodOf({ last: NOW - 10, recent: 8, now: NOW })).toBe('party')
    expect(moodOf({ last: NOW - 600, now: NOW })).toBe('happy')
    expect(moodOf({ last: NOW - 600, night: true, now: NOW })).toBe('happy')
    expect(moodOf({ last: NOW - 2 * 3600, now: NOW })).toBe('calm')
    expect(moodOf({ last: NOW - 2 * 3600, night: true, now: NOW })).toBe('sleepy')
    expect(moodOf({ last: NOW - 86400, now: NOW })).toBe('sleepy')
    expect(moodOf({ last: NOW - 4 * 86400, now: NOW })).toBe('sulky')
    expect(moodOf({ last: 0, now: NOW })).toBe('sulky')
  })

  it('counts the last ten minutes of talk', () => {
    const messages = [{ t: NOW - 3600 }, { t: NOW - 500 }, { t: NOW - 30 }, { t: NOW }]
    expect(recentOf(messages, NOW)).toBe(3)
    expect(recentOf([], NOW)).toBe(0)
  })

  it('says something when poked', () => {
    expect(lineOf({ name: 'Mochi', stage: 'egg', food: 1 }, () => 0.1)).toBe('2 more messages and Mochi hatches!')
    expect(lineOf({ name: 'Mochi', stage: 'egg', food: 2 }, () => 0.1)).toBe('1 more message and Mochi hatches!')
    expect(lineOf({ name: 'Mochi', stage: 'kid', mood: 'happy' }, () => 0.1)).toBe('I’m Mochi!')
    expect(lineOf({ name: 'Mochi', stage: 'kid', mood: 'sulky' }, () => 0.9)).toBeTruthy()
  })
})
