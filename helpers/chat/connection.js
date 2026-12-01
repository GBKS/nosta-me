import { SimplePool } from 'nostr-tools/pool'
import { verifyEvent } from 'nostr-tools/pure'
import { ROOM_KIND, ROOM_RELAYS, unwrap } from '@/helpers/chat/room.js'
import { SIGNAL_KIND, readSignal } from '@/helpers/chat/presence.js'
import { SCRIBBLE_KIND, readStroke } from '@/helpers/chat/scribble.js'
import { PROFILE_RELAYS, chunk } from '@/helpers/gm/loader.js'

/*

The connection to a room's relays while the room is open: the history, new
events as they come, sending, who's here, and the profiles of the people in
it.

 */

const HISTORY = 500

export function connectRoom(room, { onInner, onLoaded, onProfile, onSignal, onStroke }) {
  const pool = new SimplePool({ enablePing: true })
  const open = new Set()
  let closed = false
  let loaded = false

  const finishLoading = () => {
    if(loaded || closed) return
    loaded = true
    onLoaded()
  }
  // Slow or dead relays shouldn't keep the room loading
  const loadTimer = setTimeout(finishLoading, 7000)

  open.add(pool.subscribeMany(ROOM_RELAYS, { kinds: [ROOM_KIND], authors: [room.pubkey], limit: HISTORY }, {
    onevent: event => {
      if(closed) return
      const inner = unwrap(room, event)
      if(inner) onInner(inner, loaded)
    },
    oneose: () => {
      clearTimeout(loadTimer)
      finishLoading()
    }
  }))

  // Who's here and typing: only live, relays don't keep these
  if(onSignal) {
    open.add(pool.subscribeMany(ROOM_RELAYS, { kinds: [SIGNAL_KIND], authors: [room.pubkey], since: Math.floor(Date.now() / 1000) - 10 }, {
      onevent: event => {
        if(closed) return
        const signal = readSignal(room, event)
        if(signal) onSignal(signal)
      }
    }))
  }

  // The chalkboard, kept apart so doodles don't push messages out
  if(onStroke) {
    open.add(pool.subscribeMany(ROOM_RELAYS, { kinds: [SCRIBBLE_KIND], authors: [room.pubkey], limit: 300 }, {
      onevent: event => {
        if(closed) return
        const stroke = readStroke(room, event)
        if(stroke) onStroke(stroke)
      }
    }))
  }

  const asked = new Set()

  return {
    // Resolves with how many relays accepted the event.
    async publish(event) {
      if(closed) return 0
      try {
        const results = await Promise.allSettled(pool.publish(ROOM_RELAYS, event, { maxWait: 8000 }))
        return results.filter(result => result.status == 'fulfilled').length
      } catch(error) {
        return 0
      }
    },

    // Sends a signal without waiting to hear back. `force` sends even while
    // closing, for the goodbye.
    signal(event, force = false) {
      if(closed && !force) return
      try {
        pool.publish(ROOM_RELAYS, event).forEach(promise => promise.catch(() => {}))
      } catch(error) {
        // Not worth bothering anyone about
      }
    },

    // Profiles of people not asked for before.
    loadProfiles(pubkeys) {
      const fresh = pubkeys.filter(pubkey => !asked.has(pubkey))
      fresh.forEach(pubkey => asked.add(pubkey))

      for(const group of chunk(fresh, 200)) {
        const sub = pool.subscribeManyEose(PROFILE_RELAYS, { kinds: [0], authors: group }, {
          maxWait: 7000,
          onevent: event => {
            if(!closed && group.includes(event.pubkey) && verifyEvent(event)) onProfile(event)
          },
          onclose: () => open.delete(sub)
        })
        open.add(sub)
      }
    },

    // Subscriptions first, the sockets a moment later, so the relays still
    // get the CLOSE messages (see the gm loader).
    close() {
      closed = true
      clearTimeout(loadTimer)
      open.forEach(sub => sub.close())
      open.clear()
      setTimeout(() => {
        try {
          pool.destroy()
        } catch(error) {
          // Already gone
        }
      }, 1500)
    }
  }
}
