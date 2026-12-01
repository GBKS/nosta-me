/*

A YouTube player in an iframe, steered with messages instead of YouTube's
script, so nothing of theirs runs on our page. It's the privacy-enhanced
embed (youtube-nocookie.com), and it's only made once someone tunes in.

The player tells us its state once we say we're listening: -1 not started,
0 ended, 1 playing, 2 paused, 3 buffering, 5 cued.

 */

export const YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com'

export const ENDED = 0

export function embedUrl(video, start, origin) {
  const params = new URLSearchParams({
    enablejsapi: '1',
    autoplay: '1',
    playsinline: '1',
    rel: '0',
    start: String(Math.max(0, Math.floor(start || 0))),
    origin
  })
  return `${YOUTUBE_ORIGIN}/embed/${video}?${params}`
}

// Talks to the player in `iframe`. Call once its page has loaded.
export function connectPlayer(iframe, { onState, onInfo } = {}) {
  let ready = false
  let tries = 0

  function post(message) {
    if(!iframe.contentWindow) return
    iframe.contentWindow.postMessage(JSON.stringify({ ...message, id: 1, channel: 'widget' }), YOUTUBE_ORIGIN)
  }

  function onMessage(event) {
    if(event.origin != YOUTUBE_ORIGIN || event.source != iframe.contentWindow) return
    let data
    try {
      data = typeof event.data == 'string' ? JSON.parse(event.data) : event.data
    } catch(error) {
      return
    }
    if(!data || typeof data != 'object') return

    ready = true
    if(data.event == 'onStateChange' && typeof data.info == 'number') {
      onState && onState(data.info)
    } else if(data.event == 'infoDelivery' && data.info && typeof data.info == 'object') {
      onInfo && onInfo(data.info)
      if(typeof data.info.playerState == 'number') onState && onState(data.info.playerState)
    }
  }

  window.addEventListener('message', onMessage)

  // The player only answers once it's set up, so keep saying hello
  const hello = setInterval(() => {
    if(ready || ++tries > 40) return clearInterval(hello)
    post({ event: 'listening' })
  }, 250)
  post({ event: 'listening' })

  return {
    load(video, start) {
      post({ event: 'command', func: 'loadVideoById', args: [{ videoId: video, startSeconds: Math.max(0, Math.floor(start || 0)) }] })
    },
    close() {
      clearInterval(hello)
      window.removeEventListener('message', onMessage)
    }
  }
}

const titles = new Map()

// A video's title, from YouTube. Only asked for once you've tuned in.
export async function titleOf(video) {
  if(titles.has(video)) return titles.get(video)
  const request = fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + video)}`, { credentials: 'omit', referrerPolicy: 'no-referrer' })
    .then(response => response.ok ? response.json() : null)
    .then(data => data && typeof data.title == 'string' ? data.title.slice(0, 120) : '')
    .catch(() => '')
  titles.set(video, request)
  return request
}
