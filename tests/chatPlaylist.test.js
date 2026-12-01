import { describe, it, expect } from 'vitest'
import { generateSecretKey, finalizeEvent } from 'nostr-tools/pure'
import { newRoomKey, openRoom, messageTemplate, wrap, unwrap, INNER } from '@/helpers/chat/room.js'
import { createConversation, addInner } from '@/helpers/chat/conversation.js'
import { videoIdIn, tracksOf, playTemplate, readPlay, latestPlay, onAir, upNext, STALE } from '@/helpers/chat/playlist.js'
import { embedUrl } from '@/helpers/chat/youtube.js'

const ID = 'dQw4w9WgXcQ'

describe('finding videos in messages', () => {
  it('knows the usual kinds of YouTube links', () => {
    expect(videoIdIn(`https://www.youtube.com/watch?v=${ID}`)).toBe(ID)
    expect(videoIdIn(`listen to this https://youtu.be/${ID}?si=abc !!`)).toBe(ID)
    expect(videoIdIn(`https://m.youtube.com/watch?feature=share&v=${ID}`)).toBe(ID)
    expect(videoIdIn(`https://youtube.com/shorts/${ID}`)).toBe(ID)
    expect(videoIdIn(`https://music.youtube.com/watch?v=${ID}&list=x`)).toBe(ID)
    expect(videoIdIn(`https://www.youtube.com/live/${ID}`)).toBe(ID)
  })

  it('ignores other links and broken ids', () => {
    expect(videoIdIn('gm')).toBe(null)
    expect(videoIdIn(`https://evil.com/watch?v=${ID}`)).toBe(null)
    expect(videoIdIn(`https://youtube.com.evil.com/watch?v=${ID}`)).toBe(null)
    expect(videoIdIn('https://www.youtube.com/watch?v=short')).toBe(null)
    expect(videoIdIn('https://www.youtube.com/@someone')).toBe(null)
  })

  it('makes shared videos into the playlist, in order', () => {
    const room = openRoom(newRoomKey())
    const me = generateSecretKey()
    const conversation = createConversation()
    addInner(conversation, finalizeEvent(messageTemplate(room, `https://youtu.be/${ID}`, 100), me))
    addInner(conversation, finalizeEvent(messageTemplate(room, 'nice', 101), me))
    addInner(conversation, finalizeEvent(messageTemplate(room, 'https://youtu.be/aaaaaaaaaaa', 99), me))
    expect(tracksOf(conversation.messages).map(track => track.video)).toEqual(['aaaaaaaaaaa', ID])
  })
})

describe('what is playing', () => {
  const room = openRoom(newRoomKey())
  const me = generateSecretKey()

  it('goes through the room like anything else said in it', () => {
    const inner = finalizeEvent(playTemplate(room, { track: 'a'.repeat(64), video: ID }, 500), me)
    expect(inner.kind).toBe(INNER.PLAY)
    const back = unwrap(room, wrap(room, inner))
    expect(readPlay(back)).toMatchObject({ track: 'a'.repeat(64), video: ID, at: 500 })

    const conversation = createConversation()
    expect(addInner(conversation, back)).toBe('play')
    expect(addInner(conversation, back)).toBe(null)
    expect(conversation.plays).toHaveLength(1)
  })

  it('says stop with no video', () => {
    const play = readPlay(finalizeEvent(playTemplate(room, {}, 500), me))
    expect(play.video).toBe(null)
    expect(onAir(play, 510)).toBe(null)
  })

  it('turns down plays that make no sense', () => {
    const bad = content => readPlay({ id: 'x', pubkey: 'y', created_at: 1000, content: JSON.stringify(content) })
    expect(bad({ video: 'nope', at: 1000 })).toBe(null)
    expect(bad({ video: ID, at: 1000 + 3600 })).toBe(null)
    expect(readPlay({ id: 'x', pubkey: 'y', created_at: 1000, content: 'not json' })).toBe(null)
    expect(bad({ video: ID, track: 'not an id', at: 1000 }).track).toBe(null)
  })

  it('starts late joiners where the room is, until it is stale', () => {
    const play = { id: 'p', t: 1000, at: 1000, video: ID }
    expect(onAir(play, 1042)).toEqual({ play, offset: 42 })
    expect(onAir(play, 990).offset).toBe(0)
    expect(onAir(play, 1000 + STALE + 1)).toBe(null)
    expect(onAir(null)).toBe(null)
  })

  it('goes by the newest play', () => {
    const plays = [{ id: 'b', t: 10 }, { id: 'c', t: 20 }, { id: 'a', t: 20 }]
    expect(latestPlay(plays).id).toBe('c')
    expect(latestPlay([])).toBe(null)
  })

  it('knows what is up next', () => {
    const tracks = [{ id: '1', t: 10 }, { id: '2', t: 20 }, { id: '3', t: 30 }]
    expect(upNext(tracks, null).map(t => t.id)).toEqual(['1', '2', '3'])
    expect(upNext(tracks, { track: '2', t: 40 }).map(t => t.id)).toEqual(['3'])
    expect(upNext(tracks, { track: '3', t: 40 })).toEqual([])
    // After a stop, only what was added since
    expect(upNext(tracks, { track: null, video: null, t: 25 }).map(t => t.id)).toEqual(['3'])
  })
})

describe('the player', () => {
  it('embeds without cookies, starting where asked', () => {
    const url = new URL(embedUrl(ID, 42.7, 'https://nosta.me'))
    expect(url.origin).toBe('https://www.youtube-nocookie.com')
    expect(url.pathname).toBe(`/embed/${ID}`)
    expect(url.searchParams.get('start')).toBe('42')
    expect(url.searchParams.get('enablejsapi')).toBe('1')
    expect(url.searchParams.get('origin')).toBe('https://nosta.me')
  })
})
