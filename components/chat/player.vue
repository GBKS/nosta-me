<script setup>
import { ref, reactive, computed, watch, nextTick, inject, onMounted, onBeforeUnmount } from 'vue'
import { onAir, upNext } from '@/helpers/chat/playlist.js'
import { embedUrl, connectPlayer, titleOf, ENDED } from '@/helpers/chat/youtube.js'
import { vSquash, pop, centerOf } from '@/helpers/chat/motion.js'

/*

The room's TV: what's playing, what's up next, and the video itself for
whoever tuned in. Tuning in is what loads YouTube; until then this only
shows what the room shared.

Everyone tuned in starts a video where the room is, and whoever sees it end
moves the room on (see helpers/chat/playlist.js).

 */

const props = defineProps({
  tracks: Array,
  play: Object, // the latest play, or null
  viewer: String,
  profileOf: Function,
  busy: Boolean
})

// 'control' with a track to play it now, or null to stop
const emit = defineEmits(['control'])

const now = ref(Math.floor(Date.now() / 1000))
const tuned = ref(false)
const open = ref(false)
const src = ref('')
const frame = ref(null)
const strip = ref(null)
const titles = reactive({})

const fx = inject('chatFx', null)

let player = null
let clock = null
let advanceTimer = null

const air = computed(() => onAir(props.play, now.value))
const queue = computed(() => upNext(props.tracks, props.play))
const current = computed(() => air.value ? props.tracks.find(track => track.id == air.value.play.track) || { id: null, pubkey: air.value.play.pubkey, video: air.value.play.video } : null)

function titleFor(video) {
  if(!tuned.value) return 'A YouTube video'
  return titles[video] || 'YouTube video'
}

const line = computed(() => {
  if(current.value) {
    const who = props.profileOf(current.value.pubkey).name
    return queue.value.length ? `from ${who} · ${queue.value.length} up next` : `from ${who}`
  }
  if(queue.value.length) return `${queue.value.length} on the playlist`
  return 'Nothing playing'
})

function fetchTitles() {
  if(!tuned.value) return
  const videos = new Set(props.tracks.map(track => track.video))
  if(current.value) videos.add(current.value.video)
  for(const video of videos) {
    if(titles[video]) continue
    titleOf(video).then(title => { if(title) titles[video] = title })
  }
}

function tuneIn() {
  if(!air.value) return
  tuned.value = true
  src.value = embedUrl(air.value.play.video, air.value.offset, window.location.origin)
  fetchTitles()
}

function tuneOut() {
  tuned.value = false
  disconnect()
  src.value = ''
}

function disconnect() {
  if(player) player.close()
  player = null
  clearTimeout(advanceTimer)
}

function onFrameLoad() {
  disconnect()
  if(!frame.value) return
  player = connectPlayer(frame.value, {
    onState,
    onInfo(info) {
      const data = info.videoData
      if(data && typeof data.video_id == 'string' && typeof data.title == 'string' && data.title) titles[data.video_id] = data.title.slice(0, 120)
    }
  })
}

// When the video ends here, move the room on, unless someone else does first.
function onState(state) {
  if(state != ENDED || !air.value || !props.viewer) return
  const play = air.value.play
  clearTimeout(advanceTimer)
  advanceTimer = setTimeout(() => {
    if(!props.play || props.play.id != play.id) return
    emit('control', queue.value[0] || null, 'auto')
  }, 600 + Math.random() * 2000)
}

// The room switched videos
watch(() => air.value && air.value.play.id, (id, old) => {
  clearTimeout(advanceTimer)
  if(!id) {
    src.value = ''
    disconnect()
    return
  }
  if(id == old) return
  fetchTitles()
  if(!tuned.value) return
  if(player && src.value) player.load(air.value.play.video, air.value.offset)
  else src.value = embedUrl(air.value.play.video, air.value.offset, window.location.origin)
})

watch(() => props.tracks.length, fetchTitles)

// Something new came on: a little "on air!"
watch(() => props.play && props.play.id, (id, old) => {
  if(!old || !id || !air.value || !strip.value) return
  pop(strip.value, { from: 0.85, origin: '50% 50%' })
  if(fx) {
    const { x, y } = centerOf(strip.value)
    fx.lettering({ x, y, text: 'on air!', size: 30, tilt: -6, color: '#ff8a8a', rise: 24 })
  }
})

onMounted(() => {
  clock = setInterval(() => { now.value = Math.floor(Date.now() / 1000) }, 5000)
})

onBeforeUnmount(() => {
  clearInterval(clock)
  disconnect()
})
</script>

<template>
  <div class="chat-player" :class="{ '-tuned': tuned && src }">
    <div v-if="tuned && src" class="screen">
      <iframe
        ref="frame"
        :src="src"
        title="The room's YouTube player"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"
        @load="onFrameLoad"
      />
    </div>

    <div ref="strip" class="strip">
      <span class="tv" aria-hidden="true">{{ current ? '📺' : '📼' }}</span>
      <div class="what">
        <strong>{{ current ? titleFor(current.video) : 'The room\'s playlist' }}</strong>
        <span>{{ line }}</span>
      </div>
      <button v-if="current && !tuned" v-squash class="primary" title="Loads the video from YouTube" @click="tuneIn">Tune in</button>
      <button v-if="!current && queue.length && viewer" v-squash class="primary" :disabled="busy" @click="emit('control', queue[0], 'start')">▶ Play</button>
      <button v-if="current && viewer" v-squash :disabled="busy" :title="queue.length ? 'Skip to the next video, for everyone' : 'Stop, for everyone'" @click="emit('control', queue[0] || null, 'skip')">{{ queue.length ? '⏭' : '⏹' }}</button>
      <button v-if="tuned && src" v-squash title="Close the player, just for you" @click="tuneOut">✕</button>
      <button v-if="tracks.length" v-squash class="list" :aria-expanded="open" @click="open = !open">{{ open ? 'Hide' : 'List' }}</button>
    </div>

    <ol v-if="open" class="queue">
      <li v-for="track in tracks.slice().reverse()" :key="track.id" :class="{ '-now': current && current.id == track.id, '-next': queue.includes(track) }">
        <span class="avatar" :title="profileOf(track.pubkey).name">
          <img v-if="profileOf(track.pubkey).picture" :src="profileOf(track.pubkey).picture" alt="" loading="lazy" referrerpolicy="no-referrer">
        </span>
        <span class="name">{{ titleFor(track.video) }}</span>
        <span v-if="current && current.id == track.id" class="badge">now</span>
        <button v-else-if="viewer" v-squash :disabled="busy" title="Play this now, for everyone" @click="emit('control', track, 'pick')">▶</button>
      </li>
    </ol>
  </div>
</template>

<style scoped lang="scss">

.chat-player {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: 0 15px 6px 15px;

  .screen {
    position: relative;
    width: 100%;
    max-height: 34vh;
    aspect-ratio: 16 / 9;
    margin: 0 auto 8px auto;
    border-radius: 18px;
    overflow: hidden;
    background: black;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35), 0 0 0 3px rgba(42, 26, 16, 0.6);

    iframe {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
    }
  }

  .strip {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 6px 6px 12px;
    border-radius: 999px;
    background: rgba(8, 10, 32, 0.5);
  }

  .tv {
    font-size: 20px;
  }

  .what {
    display: flex;
    flex-direction: column;
    flex-grow: 1;
    min-width: 0;
    line-height: 1.2;

    strong, span {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    strong {
      font-size: 14px;
    }

    span {
      font-size: 12px;
      opacity: 0.75;
    }
  }

  button {
    flex-shrink: 0;
    min-width: 34px;
    height: 34px;
    padding: 0 12px;
    border: 0;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 700;
    color: white;
    background: rgba(255, 255, 255, 0.14);
    cursor: pointer;

    &:hover {
      background: rgba(255, 255, 255, 0.24);
    }

    &:disabled {
      opacity: 0.5;
      cursor: default;
    }

    &.primary {
      color: #4a2600;
      background: linear-gradient(180deg, #ffe08a, #ffb23e);

      &:hover {
        filter: brightness(1.08);
      }
    }
  }

  .queue {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 30vh;
    margin: 6px 0 0 0;
    padding: 8px;
    overflow-y: auto;
    list-style: none;
    border-radius: 18px;
    background: rgba(8, 10, 32, 0.55);

    li {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 4px 4px 4px 6px;
      border-radius: 12px;
      opacity: 0.6;

      &.-now, &.-next {
        opacity: 1;
      }

      &.-now {
        background: rgba(255, 224, 138, 0.18);
      }
    }

    .avatar {
      flex-shrink: 0;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      overflow: hidden;
      background: linear-gradient(135deg, #8a7ad8, #4a3f8a);

      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
    }

    .name {
      flex-grow: 1;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-size: 14px;
    }

    .badge {
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 800;
      color: #4a2600;
      background: #ffd45e;
    }
  }
}

</style>
