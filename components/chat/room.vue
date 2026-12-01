<script setup>
import { ref, shallowRef, reactive, computed, watch, nextTick, inject, onMounted, onBeforeUnmount } from 'vue'
import { useSessionStore, LOGIN_TYPE } from '@/stores/session'
import { decodeRoomKey, openRoom, roomLink, messageTemplate, wrap, nameOf, MAX_TEXT } from '@/helpers/chat/room.js'
import { createConversation, addInner, removeMessage, blocksOf } from '@/helpers/chat/conversation.js'
import { playTemplate, tracksOf, latestPlay, onAir } from '@/helpers/chat/playlist.js'
import { connectRoom } from '@/helpers/chat/connection.js'
import { rememberRoom, setReturnRoom } from '@/helpers/chat/rooms.js'
import { problemText, shortKey, peopleText } from '@/helpers/chat/text.js'
import { newSession, passTemplate, signalEvent, createPresence, applySignal, stopTyping, hereNow, loadPass, savePass, HEARTBEAT } from '@/helpers/chat/presence.js'
import { sign } from '@/helpers/gm/publisher.js'
import * as sounds from '@/helpers/gm/sounds.js'
import analytics from '@/helpers/analytics.js'
import { vSquash, pop, launch, wobble, centerOf } from '@/helpers/chat/motion.js'

/*

A chat room: the history, new messages as they arrive, and a box to write
in. What you send shows up right away and is taken back if no relay takes
it. gm and gn become sunrises (see ChatRise). YouTube links go on the
room's playlist (see ChatPlayer). Faces of who's here sit under the name,
and dots bounce while someone types (see helpers/chat/presence.js).

 */

const props = defineProps({
  code: String,
  night: Boolean,
  created: Object // the signed name of a room that was just created
})

const emit = defineEmits(['leave'])

const sessionStore = useSessionStore()
const viewer = computed(() => sessionStore.isLoggedIn && sessionStore.publicKey ? sessionStore.publicKey : null)

const room = openRoom(decodeRoomKey(props.code))
const conversation = createConversation()

const version = ref(0) // bumped whenever the conversation changes
const loaded = ref(false)
const text = ref('')
const busy = ref(false)
const toast = ref('')
const copied = ref(false)
const muted = ref(false)
const scroller = ref(null)
const profiles = reactive({})
const fresh = shallowRef(new Set()) // ids of messages that arrived while you were here

const fx = inject('chatFx', null)
const sendButton = ref(null)
const quickButton = ref(null)
const inviteButton = ref(null)

// A message that arrives while you're here springs in: yours flies up out
// of the composer, everyone else's pops up from their avatar.
const vArrive = {
  mounted(element, { value }) {
    if(!value) return
    if(value == 'mine') launch(element)
    else pop(element, { origin: '0 100%' })
  }
}

let connection = null
let toastTimer = null

// Who's here. You sign a pass once per room and week (see presence.js);
// with a private key that happens right away, with an extension only after
// your first message, so opening a room never asks for a signature.
const presence = createPresence()
const presenceVersion = ref(0)
const clock = ref(Math.floor(Date.now() / 1000))
let me = null // { session, pass }, pass is null for guests
let passing = null
let lastTyping = 0
let heartbeat = null
let ticker = null

const here = computed(() => {
  presenceVersion.value
  return hereNow(presence, viewer.value, clock.value)
})

const hereText = computed(() => {
  const names = here.value.people.map(pubkey => profileOf(pubkey).name)
  const guests = here.value.guests
  if(guests) names.push(guests == 1 ? 'a guest' : `${guests} guests`)
  if(!names.length) return ''
  return peopleText(names) + (names.length == 1 && !guests ? ' is here' : ' are here')
})

const typingText = computed(() => {
  const names = here.value.typing.map(pubkey => profileOf(pubkey).name)
  if(!names.length) return ''
  return peopleText(names) + (names.length == 1 ? ' is typing' : ' are typing')
})

// Your way of saying you're here: a pass if you have one, else as a guest.
async function getReady(allowPrompt) {
  if(!viewer.value) {
    if(!me) me = { session: newSession(), pass: null }
    return me
  }
  if(me && me.pass && me.pass.pubkey == viewer.value) return me

  const saved = loadPass(room, viewer.value)
  if(saved) return (me = saved)

  const silent = sessionStore.loginType == LOGIN_TYPE.PRIVATE_KEY
  if(!silent && !allowPrompt) return null

  if(!passing) {
    passing = (async () => {
      const session = newSession()
      try {
        const pass = await sign(passTemplate(room, session.pubkey))
        savePass(room, viewer.value, session, pass)
        me = { session, pass }
        signal('here')
      } catch(error) {
        // Fine, you just won't show up as here
      }
      passing = null
    })()
  }
  await passing
  return me && me.pass ? me : null
}

function signal(state, force = false) {
  if(!me || !connection) return
  if(state != 'gone' && document.visibilityState == 'hidden') return
  connection.signal(signalEvent(room, { ...me, state }), force)
}

function onSignal(signal) {
  if(me && signal.session == me.session.pubkey) return
  if(!applySignal(presence, signal)) return
  if(signal.who) connection.loadProfiles([signal.who])
  presenceVersion.value++
}

function onVisibility() {
  signal(document.visibilityState == 'hidden' ? 'gone' : 'here', true)
}

function onPageHide() {
  signal('gone', true)
}

// Tell the room you're typing, at most every few seconds.
watch(text, value => {
  const now = Date.now()
  if(!value.trim() || !me || !me.pass || now - lastTyping < 3000) return
  lastTyping = now
  signal('typing')
})

const vFace = {
  mounted(element) {
    pop(element, { from: 0, origin: '50% 50%' })
  }
}

const blocks = computed(() => {
  version.value
  return blocksOf(conversation.messages)
})

const tracks = computed(() => {
  version.value
  return tracksOf(conversation.messages)
})

const latest = computed(() => {
  version.value
  return latestPlay(conversation.plays)
})

const roomName = computed(() => {
  version.value
  return conversation.about ? nameOf(conversation.about) : ''
})

const loginLink = { path: '/login/options', query: { next: '/chat' } }

function profileOf(pubkey) {
  return profiles[pubkey] || { name: shortKey(pubkey), picture: '' }
}

function storeProfile(event) {
  let content
  try {
    content = JSON.parse(event.content)
  } catch(error) {
    return
  }
  if(!content || typeof content != 'object') return
  const old = profiles[event.pubkey]
  if(old && old.t >= event.created_at) return

  const picture = typeof content.picture == 'string' && /^https:\/\//i.test(content.picture) ? content.picture : ''
  const name = [content.display_name, content.displayName, content.name].find(value => typeof value == 'string' && value.trim()) || ''
  profiles[event.pubkey] = { name: name.trim().slice(0, 40) || shortKey(event.pubkey), picture, t: event.created_at }
}

function showToast(value) {
  toast.value = value
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 5000)
}

function isNearBottom() {
  const element = scroller.value
  return !element || element.scrollHeight - element.scrollTop - element.clientHeight < 160
}

function scrollToBottom(smooth = true) {
  nextTick(() => {
    const element = scroller.value
    if(element) element.scrollTo({ top: element.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  })
}

function markFresh(id) {
  const next = new Set(fresh.value)
  next.add(id)
  fresh.value = next
}

// An inner event from the relays. Live ones get a sound.
function onInner(inner, live) {
  const stick = isNearBottom()
  const result = addInner(conversation, inner)
  if(!result) return

  if(result == 'about') {
    rememberRoom(props.code, nameOf(inner))
  } else if(result == 'play') {
    connection.loadProfiles([inner.pubkey])
  } else {
    connection.loadProfiles([inner.pubkey])
    stopTyping(presence, inner.pubkey)
    presenceVersion.value++
    if(live) {
      markFresh(result.id)
      if(!result.greeting) sounds.chime(1, 0.04)
    }
  }

  version.value++
  if(live && stick) scrollToBottom()
}

function onLoaded() {
  loaded.value = true
  scrollToBottom(false)
}

// Signs, shows and publishes something said in the room.
async function send(value) {
  const content = String(value || '').trim()
  if(!content || busy.value) return

  busy.value = true
  const fromQuick = value != text.value
  const button = fromQuick ? quickButton.value : sendButton.value
  if(button && fx) {
    const { x, y } = centerOf(button)
    fx.lines({ x, y, angle: -Math.PI / 2 - 0.5, count: 4, length: 26 })
  }
  if(fromQuick && button) wobble(button)
  let inner
  try {
    inner = await sign(messageTemplate(room, content))
  } catch(error) {
    busy.value = false
    showToast(problemText(error.message))
    return
  }

  const message = addInner(conversation, inner, { pending: true })
  busy.value = false
  if(!message) return
  if(value === text.value) text.value = ''
  markFresh(message.id)
  version.value++
  scrollToBottom()
  analytics.track('chat-send', { type: message.greeting || (message.video ? 'video' : 'text') })

  const accepted = await connection.publish(wrap(room, inner))
  if(accepted == 0) {
    removeMessage(conversation, message.id)
    if(!text.value) text.value = content
    showToast(problemText('no-relay'))
  } else {
    message.pending = false
    lastTyping = 0
    // Having said something, you can show up as here
    if(!me || !me.pass) getReady(true)
    // A video shared while the TV is off starts playing
    if(message.video && !onAir(latestPlay(conversation.plays))) control({ id: message.id, video: message.video }, 'add')
  }
  version.value++
}

// Tells the room what to play: a track, or null to stop.
async function control(track, how) {
  if(busy.value || !viewer.value) return
  busy.value = true
  let inner
  try {
    inner = await sign(playTemplate(room, track ? { track: track.id, video: track.video } : {}))
  } catch(error) {
    busy.value = false
    showToast(problemText(error.message))
    return
  }
  busy.value = false

  if(addInner(conversation, inner) != 'play') return
  version.value++
  analytics.track('chat-play', { how, what: track ? 'video' : 'stop' })

  const accepted = await connection.publish(wrap(room, inner))
  if(accepted == 0) {
    conversation.plays = conversation.plays.filter(play => play.id != inner.id)
    conversation.ids.delete(inner.id)
    version.value++
    showToast(problemText('no-relay'))
  }
}

function onKeydown(event) {
  if(event.key == 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    send(text.value)
  }
}

function logIn() {
  setReturnRoom(props.code)
}

async function copyLink() {
  const link = roomLink(room, window.location.origin)
  try {
    await navigator.clipboard.writeText(link)
    copied.value = true
    if(fx && inviteButton.value) {
      const { x, y } = centerOf(inviteButton.value)
      fx.lettering({ x, y: y + 6, text: 'copied!', size: 26, tilt: 8, color: '#ffe08a' })
    }
    setTimeout(() => { copied.value = false }, 2500)
  } catch(error) {
    window.prompt('Copy this link and send it to your friends:', link)
  }
}

function toggleMute() {
  muted.value = !muted.value
  sounds.setMuted(muted.value)
}

function timeOf(t) {
  return new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

onMounted(async () => {
  muted.value = sounds.isMuted()
  rememberRoom(props.code)
  connection = connectRoom(room, { onInner, onLoaded, onProfile: storeProfile, onSignal })
  if(viewer.value) connection.loadProfiles([viewer.value])

  getReady(false).then(() => signal('here'))
  heartbeat = setInterval(() => signal('here'), HEARTBEAT * 1000)
  ticker = setInterval(() => { clock.value = Math.floor(Date.now() / 1000) }, 3000)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)

  // A room that was just created: its name goes out first
  if(props.created) {
    addInner(conversation, props.created)
    rememberRoom(props.code, nameOf(props.created))
    version.value++
    const accepted = await connection.publish(wrap(room, props.created))
    if(accepted == 0) showToast("Couldn't reach any relay to save the room's name.")
  }
})

onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  clearInterval(heartbeat)
  clearInterval(ticker)
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', onPageHide)
  signal('gone', true)
  if(connection) connection.close()
})
</script>

<template>
  <div class="chat-room">
    <div class="bar">
      <button v-squash class="back" aria-label="All rooms" title="All rooms" @click="emit('leave')">‹</button>
      <div class="title">
        <h1>{{ roomName || (loaded ? 'Unnamed room' : '…') }}</h1>
        <div v-if="hereText" class="here">
          <span class="faces">
            <span v-for="pubkey in here.people.slice(0, 5)" :key="pubkey" v-face class="face" :title="profileOf(pubkey).name">
              <img v-if="profileOf(pubkey).picture" :src="profileOf(pubkey).picture" alt="" referrerpolicy="no-referrer">
            </span>
          </span>
          <span class="dot" aria-hidden="true" />
          <span class="words">{{ hereText }}</span>
        </div>
      </div>
      <button ref="inviteButton" v-squash class="invite" @click="copyLink">{{ copied ? 'Link copied' : 'Invite' }}</button>
      <button
        v-squash
        class="mute"
        :aria-label="muted ? 'Turn sound on' : 'Turn sound off'"
        :title="muted ? 'Sound off' : 'Sound on'"
        @click="toggleMute"
      >{{ muted ? '🔇' : '🔊' }}</button>
    </div>

    <ChatPlayer
      v-if="tracks.length || latest"
      :tracks="tracks"
      :play="latest"
      :viewer="viewer"
      :profileOf="profileOf"
      :busy="busy"
      @control="control"
    />

    <div ref="scroller" class="messages">
      <div class="inner">
        <p v-if="!loaded" class="quiet">Opening the room…</p>
        <p v-else-if="!blocks.length" class="quiet">Nobody has said anything yet. Say gm, share a YouTube link to start the room's playlist, or send the link to a friend with Invite.</p>

        <template v-for="(block, index) in blocks" :key="block.key">
          <ChatRise
            v-if="block.type == 'rise'"
            :block="block"
            :fresh="fresh"
            :profileOf="profileOf"
            :viewer="viewer"
            :busy="busy"
            :last="index == blocks.length - 1"
            @join="send(block.greeting == 'gn' ? 'gn 🌙' : 'gm ☀️')"
          />
          <div v-else class="group" :class="{ '-mine': block.pubkey == viewer }">
            <NuxtLink class="avatar" :to="'/' + block.pubkey" :title="profileOf(block.pubkey).name">
              <img v-if="profileOf(block.pubkey).picture" :src="profileOf(block.pubkey).picture" alt="" loading="lazy" referrerpolicy="no-referrer">
            </NuxtLink>
            <div class="bubbles">
              <div class="who">{{ profileOf(block.pubkey).name }} · {{ timeOf(block.messages[0].t) }}</div>
              <template v-for="message in block.messages" :key="message.id">
                <div
                  v-arrive="fresh.has(message.id) ? (message.pubkey == viewer ? 'mine' : 'theirs') : null"
                  class="bubble"
                  :class="{ '-pending': message.pending }"
                >{{ message.text }}</div>
                <div v-if="message.video && !message.pending" class="on-playlist">
                  📼 On the playlist
                  <button
                    v-if="viewer && !(latest && latest.track == message.id && onAir(latest))"
                    v-squash
                    :disabled="busy"
                    title="Play this now, for everyone"
                    @click="control({ id: message.id, video: message.video }, 'chat')"
                  >▶ Play now</button>
                </div>
              </template>
            </div>
          </div>
        </template>

        <div v-if="typingText" class="typing" role="status">
          <span class="faces">
            <span v-for="pubkey in here.typing.slice(0, 3)" :key="pubkey" class="face">
              <img v-if="profileOf(pubkey).picture" :src="profileOf(pubkey).picture" alt="" referrerpolicy="no-referrer">
            </span>
          </span>
          <span class="dots" aria-hidden="true"><i /><i /><i /></span>
          <span class="words">{{ typingText }}</span>
        </div>
      </div>
    </div>

    <div class="composer">
      <template v-if="viewer">
        <button ref="quickButton" v-squash class="quick" :disabled="busy" :title="night ? 'Say gn' : 'Say gm'" @click="send(night ? 'gn 🌙' : 'gm ☀️')">{{ night ? '🌙' : '☀️' }}</button>
        <textarea
          v-model="text"
          rows="1"
          :maxlength="MAX_TEXT"
          placeholder="Say something"
          aria-label="Message"
          @keydown="onKeydown"
        />
        <button ref="sendButton" v-squash class="send" :disabled="busy || !text.trim()" @click="send(text)">Send</button>
      </template>
      <NuxtLink v-else v-squash class="login" :to="loginLink" @click="logIn">Log in to join in</NuxtLink>
    </div>

    <Transition name="toast">
      <div v-if="toast" class="toast" role="status">{{ toast }}</div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">

.chat-room {
  position: absolute;
  box-sizing: border-box;

  *, *::before, *::after {
    box-sizing: border-box;
  }

  inset: 0;
  display: flex;
  flex-direction: column;
  padding-top: 70px;

  .bar {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
    padding: 0 15px 10px 15px;

    .title {
      flex-grow: 1;
      min-width: 0;
    }

    .here {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 2px;
      font-size: 13px;
      font-weight: 700;
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.4);

      .words {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }

      .dot {
        flex-shrink: 0;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #7dffa8;
        box-shadow: 0 0 8px #7dffa8;
      }
    }

    h1 {
      color: white;
      min-width: 0;
      margin: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-family: 'PoetsenOne';
      font-size: 28px;
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.3);
    }

    button {
      flex-shrink: 0;
      height: 38px;
      border: 0;
      border-radius: 999px;
      font-size: 15px;
      font-weight: 700;
      color: white;
      background: rgba(8, 10, 32, 0.45);
      cursor: pointer;
      transition: background 150ms $ease;

      &:hover {
        background: rgba(8, 10, 32, 0.7);
      }
    }

    .back, .mute {
      width: 38px;
      font-size: 22px;
      line-height: 1;
    }

    .mute {
      font-size: 16px;
    }

    .invite {
      padding: 0 18px;
    }

    @include media-query(small) {
      h1 {
        font-size: 22px;
      }
    }
  }

  .messages {
    flex-grow: 1;
    overflow-y: auto;
    overscroll-behavior: contain;

    .inner {
      display: flex;
      flex-direction: column;
      gap: 14px;
      max-width: 760px;
      min-height: 100%;
      margin: 0 auto;
      padding: 20px 15px;
      justify-content: flex-end;
    }
  }

  .faces {
    display: flex;
    flex-shrink: 0;

    .face {
      width: 22px;
      height: 22px;
      margin-left: -6px;
      border-radius: 50%;
      overflow: hidden;
      background: linear-gradient(135deg, #8a7ad8, #4a3f8a);
      box-shadow: 0 0 0 2px rgba(8, 10, 32, 0.6);

      &:first-child {
        margin-left: 0;
      }

      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
    }
  }

  .typing {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 700;
    text-shadow: 0 1px 6px rgba(0, 0, 0, 0.4);

    .dots {
      display: flex;
      gap: 4px;
      padding: 10px 14px;
      border-radius: 18px 18px 18px 6px;
      background: rgba(255, 255, 255, 0.92);

      i {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #6a6a8a;
        animation: typing-bounce 1s infinite;

        &:nth-child(2) {
          animation-delay: 0.15s;
        }

        &:nth-child(3) {
          animation-delay: 0.3s;
        }
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .dots i {
        animation: none;
      }
    }
  }

  .quiet {
    color: white;
    margin: auto 0 0 0;
    padding: 14px 20px;
    border-radius: 20px;
    align-self: center;
    text-align: center;
    background: rgba(8, 10, 32, 0.45);
  }

  .group {
    display: flex;
    gap: 10px;
    align-items: flex-end;
    max-width: 85%;

    .avatar {
      flex-shrink: 0;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      overflow: hidden;
      background: linear-gradient(135deg, #8a7ad8, #4a3f8a);

      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
    }

    .bubbles {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      min-width: 0;
    }

    .who {
      margin: 0 0 2px 14px;
      font-size: 12px;
      font-weight: 700;
      opacity: 0.8;
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.4);
    }

    .bubble {
      max-width: 100%;
      padding: 10px 16px;
      border-radius: 20px 20px 20px 6px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      line-height: 1.4;
      color: #1a1a2e;
      background: rgba(255, 255, 255, 0.92);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
      transform-origin: 0 100%;


      &.-pending {
        opacity: 0.6;
      }
    }

    .on-playlist {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 6px;
      font-size: 12px;
      font-weight: 700;
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.4);

      button {
        height: 26px;
        padding: 0 10px;
        border: 0;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 800;
        color: #4a2600;
        background: linear-gradient(180deg, #ffe08a, #ffb23e);
        cursor: pointer;

        &:disabled {
          opacity: 0.5;
          cursor: default;
        }
      }
    }

    &.-mine {
      align-self: flex-end;
      flex-direction: row-reverse;

      .bubbles {
        align-items: flex-end;
      }

      .who {
        margin: 0 14px 2px 0;
      }

      .bubble {
        border-radius: 20px 20px 6px 20px;
        color: #4a2600;
        background: linear-gradient(180deg, #ffe7a6, #ffc766);
        transform-origin: 100% 100%;
      }
    }
  }

  .composer {
    display: flex;
    gap: 8px;
    align-items: flex-end;
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
    padding: 10px 15px 18px 15px;

    textarea {
      flex-grow: 1;
      min-width: 0;
      max-height: 140px;
      padding: 13px 18px;
      border: 0;
      border-radius: 24px;
      resize: none;
      field-sizing: content;
      font: inherit;
      font-size: 16px;
      color: #1a1a2e;
      background: rgba(255, 255, 255, 0.95);
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
    }

    button, .login {
      flex-shrink: 0;
      height: 48px;
      border: 0;
      border-radius: 999px;
      font-size: 16px;
      font-weight: 800;
      cursor: pointer;
      text-decoration: none;
      transition: transform 150ms $ease, opacity 150ms $ease;

      &:hover {
        filter: brightness(1.08);
      }

      &:disabled {
        opacity: 0.5;
        transform: none;
        cursor: default;
      }
    }

    .quick {
      width: 48px;
      font-size: 22px;
      background: rgba(8, 10, 32, 0.45);
    }

    .send, .login {
      padding: 0 22px;
      color: #4a2600;
      background: linear-gradient(180deg, #ffe08a, #ffb23e);
    }

    .login {
      display: flex;
      align-items: center;
      margin: 0 auto;
    }
  }

  .toast {
    position: absolute;
    left: 50%;
    bottom: 90px;
    transform: translateX(-50%);
    max-width: calc(100% - 30px);
    padding: 12px 20px;
    border-radius: 16px;
    background: rgba(8, 10, 32, 0.85);
  }
}

@keyframes typing-bounce {
  0%, 60%, 100% {
    transform: translateY(0);
  }
  30% {
    transform: translateY(-5px);
  }
}

.toast-enter-active, .toast-leave-active {
  transition: opacity 250ms $ease;
}

.toast-enter-from, .toast-leave-to {
  opacity: 0;
}

</style>
