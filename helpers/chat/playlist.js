import { INNER } from '@/helpers/chat/room.js'

/*

The room's shared YouTube playlist.

Sharing a YouTube link in the chat puts the video on the playlist; the
playlist is just the messages that have one. What is playing is said with
an inner event of its own (INNER.PLAY): which video, and when it started.
Everyone who tunes in starts it at that point, so the room watches together.
Whoever is tuned in when a video ends moves the room on to the next one.

Nothing loads from YouTube until you tune in.

 */

// A play older than this has surely ended, even if nobody saw it end.
export const STALE = 3 * 3600

const ID = /^[A-Za-z0-9_-]{11}$/
const HOSTS = /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com)$/i

// The id of the first YouTube video linked in a text, or null.
export function videoIdIn(text) {
  const links = String(text || '').match(/https?:\/\/[^\s<>"]+/gi) || []

  for(const link of links) {
    let url
    try {
      url = new URL(link)
    } catch(error) {
      continue
    }

    let id = null
    if(/^(?:www\.)?youtu\.be$/i.test(url.hostname)) {
      id = url.pathname.split('/')[1]
    } else if(HOSTS.test(url.hostname)) {
      const parts = url.pathname.split('/')
      if(parts[1] == 'watch') id = url.searchParams.get('v')
      else if(['shorts', 'live', 'embed', 'v'].includes(parts[1])) id = parts[2]
    }

    if(id && ID.test(id)) return id
  }

  return null
}

// The playlist: messages with a video, oldest first.
export function tracksOf(messages) {
  const tracks = []
  for(const message of messages) {
    if(message.video) tracks.push({ id: message.id, pubkey: message.pubkey, t: message.t, video: message.video })
  }
  return tracks
}

export function playTemplate(room, { track = null, video = null } = {}, now = Math.floor(Date.now() / 1000)) {
  return {
    kind: INNER.PLAY,
    created_at: now,
    tags: [['room', room.pubkey]],
    content: JSON.stringify(video ? { track, video, at: now } : { track: null, video: null, at: now })
  }
}

// What a play event says, or null if it doesn't make sense.
export function readPlay(inner) {
  let content
  try {
    content = JSON.parse(inner.content)
  } catch(error) {
    return null
  }
  if(!content || typeof content != 'object') return null

  const at = Number.isInteger(content.at) ? content.at : inner.created_at
  // A start time far from when it was said is not believable
  if(Math.abs(at - inner.created_at) > 600) return null

  if(content.video == null) return { id: inner.id, pubkey: inner.pubkey, t: inner.created_at, track: null, video: null, at }
  if(typeof content.video != 'string' || !ID.test(content.video)) return null
  const track = typeof content.track == 'string' && /^[0-9a-f]{64}$/.test(content.track) ? content.track : null

  return { id: inner.id, pubkey: inner.pubkey, t: inner.created_at, track, video: content.video, at }
}

// The latest of a list of plays.
export function latestPlay(plays) {
  let latest = null
  for(const play of plays) {
    if(!latest || play.t > latest.t || (play.t == latest.t && play.id > latest.id)) latest = play
  }
  return latest
}

// What's on right now: { play, offset } in seconds, or null.
export function onAir(play, now = Math.floor(Date.now() / 1000)) {
  if(!play || !play.video) return null
  const offset = Math.max(0, now - play.at)
  if(offset > STALE) return null
  return { play, offset }
}

// The tracks still to come after what's playing. With nothing playing,
// everything added since the last play is up next.
export function upNext(tracks, play) {
  if(!play) return tracks.slice()
  const i = play.track ? tracks.findIndex(track => track.id == play.track) : -1
  if(i != -1) return tracks.slice(i + 1)
  return tracks.filter(track => track.t > play.t)
}
