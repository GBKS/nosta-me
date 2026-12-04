<script setup>
import { ref, shallowRef, reactive, computed, watch, nextTick, inject, onMounted, onBeforeUnmount } from 'vue'
import { useSessionStore, LOGIN_TYPE } from '@/stores/session'
import { decodeRoomKey, openRoom, roomLink, messageTemplate, reactionTemplate, wrap, nameOf, MAX_TEXT, REACTIONS, MAX_SIZE, FUSES, SNAIL_DELAY, LOOKS, FONTS } from '@/helpers/chat/room.js'
import { createConversation, addInner, removeMessage, blocksOf, reactionsOf, explode, arrived, arrivalOf } from '@/helpers/chat/conversation.js'
import { playTemplate, tracksOf, latestPlay, onAir } from '@/helpers/chat/playlist.js'
import { connectRoom } from '@/helpers/chat/connection.js'
import { rememberRoom, setReturnRoom } from '@/helpers/chat/rooms.js'
import { problemText, shortKey, peopleText } from '@/helpers/chat/text.js'
import { newSession, passTemplate, signalEvent, createPresence, applySignal, stopTyping, hereNow, loadPass, savePass, HEARTBEAT } from '@/helpers/chat/presence.js'
import { strokeEvent, readStroke, visibleStrokes, COLORS, WIDTHS } from '@/helpers/chat/scribble.js'
import { SOUNDS, soundNamed, soundState, createLimiter, playSound } from '@/helpers/chat/soundboard.js'
import { BACKDROPS, backdropNamed, backdropTemplate } from '@/helpers/chat/backdrops.js'
import { THINGS, thingNamed, throwState } from '@/helpers/chat/throwing.js'
import { bigEmojiCount, KAOMOJI, ARMS, withArms, addToDraft, wordsOf } from '@/helpers/chat/faces.js'
import { petOf, foodOf, stageOf, lastFed, moodOf, recentOf } from '@/helpers/chat/pet.js'
import { sign } from '@/helpers/gm/publisher.js'
import * as sounds from '@/helpers/gm/sounds.js'
import analytics from '@/helpers/analytics.js'
import { vSquash, pop, launch, wobble, shake, centerOf, reducedMotion } from '@/helpers/chat/motion.js'

/*

A chat room: the history, new messages as they arrive, and a box to write
in. What you send shows up right away and is taken back if no relay takes
it. gm and gn become sunrises (see ChatRise). YouTube links go on the
room's playlist (see ChatPlayer). Faces of who's here sit under the name,
and dots bounce while someone types (see helpers/chat/presence.js).

Tap a message to react; hold the emoji to charge it up into a super
reaction. The 💣 next to the box arms TNT: the next message blows up after
its fuse burns down. ✏️ turns the sky into a chalkboard everyone can
scribble on (see ChatScribble). 🎛️ opens the soundboard: silly sounds
everyone in the room hears right then, sent along with the presence
signals. Messages can be sent by pigeon, snail or dino (the ✨ menu, which
also arms TNT); a snail takes a minute, crawling along the bottom. The
same menu picks how your bubbles look, which sticks until you change it,
and holds kaomoji to add to what you're writing (see helpers/chat/faces.js).
It also picks how the words of your next message are written: shouted,
whispered, waving, rainbow, typewriter or fancy.
A message of only one to three emoji shows big, without a bubble.
Tap the room's name to change what's behind the messages, for everyone (see
ChatBackdrop).
Tap someone's face to throw a tomato (or a heart) at them, for everyone to
see (see helpers/chat/throwing.js).
The room's pet sits in the corner, eating what's said (see ChatPet).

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
const roomElement = ref(null)

const picking = ref(null) // the message whose reaction picker is open
const charge = ref(null) // { emoji, size } while an emoji is held down
const fuse = ref(0) // seconds of fuse for the next message, 0 for none
let chargeTimer = null
const carrier = ref(null) // the animal carrying the next message
const sendAsOpen = ref(false)
const textarea = ref(null)

// How the words of the next message are written
const FONT_NAMES = { plain: 'Plain', shout: 'Shout', whisper: 'Whisper', wave: 'Wave', rainbow: 'Rainbow', mono: 'Typewriter', fancy: 'Fancy' }
const font = ref('plain')

// How your bubbles look; remembered for all rooms
const LOOK_STORAGE = 'chatLook'
const LOOK_NAMES = { classic: 'Classic', comic: 'Comic', neon: 'Neon', sticky: 'Sticky note', holo: 'Holo', pixel: 'Pixel' }
const look = ref('classic')

function pickLook(value) {
  look.value = LOOKS.includes(value) ? value : 'classic'
  try {
    localStorage.setItem(LOOK_STORAGE, look.value)
  } catch(error) {
    // Private mode; it just won't be remembered
  }
}

// The chalkboard
const strokes = shallowRef([])
const freshStrokes = new Set()
const drawing = ref(false)
const chalk = ref(1) // color
const thickness = ref(1)
const wipeArmed = ref(false)
let wipeTimer = null

// The soundboard
const boardOpen = ref(false)
const boardButton = ref(null)
const soundLimiter = createLimiter()
const myLimiter = createLimiter()

// What's behind the messages
const backdropsOpen = ref(false)
// Throwing things
const aiming = ref(null) // the person you're about to throw at
const throwLimiter = createLimiter()
const myThrowLimiter = createLimiter(600)

// A message that arrives while you're here springs in: yours flies up out
// of the composer, everyone else's pops up from their avatar.
const vArrive = {
  mounted(element, { value }) {
    if(!value) return
    if(value == 'pigeon' || value == 'dino' || value == 'snail') return deliver(element, value)
    if(value == 'mine') launch(element)
    else pop(element, { origin: '0 100%' })
  }
}

// An animal brings the message in: the bubble shows up when it gets there.
function deliver(element, animal) {
  if(!fx) return pop(element, { origin: '0 100%' })
  const { x, y } = centerOf(element)

  if(animal == 'snail') {
    pop(element, { origin: '0 100%' })
    fx.lettering({ x, y: y - 24, text: '🐌 delivered!', size: 24, tilt: -6, color: '#b8ffb0', rise: 20 })
    return
  }

  element.style.opacity = '0'
  const show = () => {
    element.style.opacity = ''
    pop(element, { from: animal == 'dino' ? 0.2 : 0.5, origin: '50% 100%' })
  }

  if(animal == 'pigeon') {
    fx.fly({
      from: { x: window.innerWidth + 40, y: Math.max(40, y - 200) },
      to: { x, y: y - 10 },
      emoji: '🕊️',
      size: 46,
      duration: 800,
      onArrive() {
        show()
        fx.particles({ x, y: y - 10, items: ['🪶'], count: 3, size: 18, speed: 160, gravity: 300 })
        fx.fly({ from: { x, y: y - 10 }, to: { x: -60, y: Math.max(-60, y - 320) }, emoji: '🕊️', size: 46, duration: 900 })
      }
    })
    return
  }

  // Dino: drops in from above and lands hard
  fx.fly({
    from: { x, y: -120 },
    to: { x, y: y - 20 },
    emoji: '🦖',
    size: 72,
    duration: 520,
    fall: true,
    onArrive() {
      show()
      fx.burst({ x, y: y + 10, size: 150, color: '#b8ffb0', spikes: 9 })
      fx.lettering({ x, y: y - 50, text: 'STOMP!', size: 46, tilt: 6, color: '#7dffa8' })
      shake(roomElement.value, 16)
      fx.fly({ from: { x, y: y - 20 }, to: { x: x + (x > window.innerWidth / 2 ? -1 : 1) * 260, y: window.innerHeight + 120 }, emoji: '🦖', size: 72, duration: 700, lift: 120, vanish: true })
    }
  })
}

// How a message shows up: animated only if it arrived while you were here
function arrival(message) {
  if(!fresh.value.has(message.id)) return null
  if(message.by) return message.by
  return message.pubkey == viewer.value ? 'mine' : 'theirs'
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
  // Sounds are for right now; one that took a while to arrive is skipped
  if(signal.state == 'sound' && signal.who && Math.abs(Date.now() / 1000 - signal.t) <= 5 && soundLimiter(signal.session)) {
    hearSound(signal.sound, signal.who)
  }
  if(signal.state == 'throw' && signal.who && Math.abs(Date.now() / 1000 - signal.t) <= 5 && throwLimiter(signal.session)) {
    connection.loadProfiles([signal.who, signal.target])
    showThrow(signal.thing, signal.who, signal.target, null)
  }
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

// Washing away is slow, so a minute's precision is plenty
const minute = computed(() => clock.value - clock.value % 60)
const shownStrokes = computed(() => visibleStrokes(strokes.value, minute.value))

// What's here and what's still on its way (snails)
const arrivals = ref(0) // bumped when a snail gets there
const delivery = computed(() => {
  version.value
  arrivals.value
  return arrived(conversation.messages)
})

const blocks = computed(() => blocksOf(delivery.value.here))
const coming = computed(() => delivery.value.coming)

const tracks = computed(() => tracksOf(delivery.value.here))

// The room's pet: same for everyone, fed by everything said
const pet = petOf(room.pubkey)
const petRef = ref(null)
const food = computed(() => {
  version.value
  return foodOf(conversation)
})
const petStage = computed(() => stageOf(food.value))
const petMood = computed(() => {
  version.value
  return moodOf({ last: lastFed(conversation), recent: recentOf(delivery.value.here, minute.value), night: props.night, now: minute.value })
})

function feedPet() {
  if(petRef.value) petRef.value.feed()
}

function cheerPet() {
  if(petRef.value) petRef.value.cheer()
}

const latest = computed(() => {
  version.value
  return latestPlay(conversation.plays)
})

const backdrop = computed(() => {
  version.value
  return conversation.backdrop
})

const backdropName = computed(() => backdrop.value ? backdrop.value.name : 'sky')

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
  } else if(result.reaction) {
    connection.loadProfiles([inner.pubkey])
    if(live) nextTick(() => {
      celebrate(result.reaction)
      cheerPet()
    })
  } else if(result == 'play') {
    connection.loadProfiles([inner.pubkey])
  } else if(result == 'backdrop') {
    connection.loadProfiles([inner.pubkey])
    if(live && inner.pubkey != viewer.value) {
      showToast(`${profileOf(inner.pubkey).name} changed the backdrop to ${backdropNamed(conversation.backdrop.name).label}.`)
    }
  } else {
    connection.loadProfiles([inner.pubkey])
    stopTyping(presence, inner.pubkey)
    presenceVersion.value++
    if(live) {
      markFresh(result.id)
      if(!result.greeting) sounds.chime(1, 0.04)
      nextTick(feedPet)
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
    inner = await sign(messageTemplate(room, content, undefined, { fuse: fromQuick ? 0 : fuse.value, by: fromQuick ? null : carrier.value, look: look.value, font: fromQuick ? null : font.value }))
  } catch(error) {
    busy.value = false
    showToast(problemText(error.message))
    return
  }

  const message = addInner(conversation, inner, { pending: true })
  busy.value = false
  if(!message) return
  if(value === text.value) text.value = ''
  if(!fromQuick) {
    fuse.value = 0
    carrier.value = null
    font.value = 'plain'
    sendAsOpen.value = false
  }
  markFresh(message.id)
  version.value++
  scrollToBottom()
  nextTick(feedPet)
  analytics.track('chat-send', { type: message.greeting || (message.video ? 'video' : 'text'), tnt: message.expires ? 'yes' : 'no', by: message.by || 'none', look: message.look, font: message.font })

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

// Reactions

function togglePicker(message) {
  if(!viewer.value || message.pending) return
  picking.value = picking.value == message.id ? null : message.id
}

// Hold an emoji to charge it: every bit longer makes it bigger.
function startCharge(emoji) {
  stopCharge()
  charge.value = { emoji, size: 1 }
  chargeTimer = setInterval(() => {
    if(!charge.value || charge.value.size >= MAX_SIZE) return
    charge.value = { emoji, size: charge.value.size + 1 }
    sounds.chime(charge.value.size, 0.03)
  }, 450)
}

function stopCharge() {
  clearInterval(chargeTimer)
  clearTimeout(wipeTimer)
  const held = charge.value
  charge.value = null
  return held
}

function releaseCharge(message) {
  const held = stopCharge()
  if(held) react(message, held.emoji, held.size)
}

async function react(message, emoji, size = 1) {
  picking.value = null
  if(busy.value || !viewer.value) return
  busy.value = true
  let inner
  try {
    inner = await sign(reactionTemplate(room, message, emoji, size))
  } catch(error) {
    busy.value = false
    showToast(problemText(error.message))
    return
  }
  busy.value = false

  const result = addInner(conversation, inner)
  if(!result || !result.reaction) return
  version.value++
  nextTick(() => {
    celebrate(result.reaction)
    cheerPet()
  })
  analytics.track('chat-react', { size: String(size) })

  const accepted = await connection.publish(wrap(room, inner))
  if(accepted == 0) {
    const forMessage = conversation.reactions.get(message.id)
    if(forMessage) forMessage.delete(inner.pubkey + emoji)
    conversation.ids.delete(inner.id)
    version.value++
    showToast(problemText('no-relay'))
  }
}

function bubbleOf(id) {
  return scroller.value ? scroller.value.querySelector(`[data-id="${id}"]`) : null
}

// Emoji fly off the message; the bigger the reaction, the bigger the show.
function celebrate(reaction) {
  const bubble = bubbleOf(reaction.target)
  if(!bubble || !fx) return
  const { x, y } = centerOf(bubble)
  const size = reaction.size
  fx.particles({ x, y, items: [reaction.emoji], count: [4, 10, 22][size - 1], size: [24, 32, 44][size - 1], speed: [320, 460, 620][size - 1] })
  if(size >= 2) fx.burst({ x, y, size: size == 3 ? 160 : 100, color: '#ffe08a' })
  if(size == 3) {
    fx.lettering({ x, y: y - 30, text: 'SUPER!', size: 44, tilt: -8, color: '#ff9ad5' })
    shake(roomElement.value, 10)
    sounds.chime(3, 0.06)
  }
}

// TNT

// Sending as: who carries it, and TNT

const CARRIERS = [
  { by: null, emoji: '💬', label: 'Just send' },
  { by: 'pigeon', emoji: '🕊️', label: 'Pigeon' },
  { by: 'snail', emoji: '🐌', label: 'Snail (1 min)' },
  { by: 'dino', emoji: '🦖', label: 'Dino' }
]

const sendAsLabel = computed(() => {
  const animal = CARRIERS.find(option => option.by && option.by == carrier.value)
  const parts = []
  if(animal) parts.push(animal.emoji)
  if(font.value != 'plain') parts.push('🔤')
  if(fuse.value) parts.push('💣')
  return parts.join('') || '✨'
})

const sendAsText = computed(() => {
  const animal = CARRIERS.find(option => option.by && option.by == carrier.value)
  const parts = []
  if(animal) parts.push('By ' + animal.label.replace(' (1 min)', '').toLowerCase())
  if(font.value != 'plain') parts.push(parts.length ? FONT_NAMES[font.value].toLowerCase() + ' text' : FONT_NAMES[font.value] + ' text')
  if(fuse.value) parts.push('blows up after ' + fuseLabel(fuse.value))
  return parts.join(', ')
})

// Kaomoji from the ✨ menu go at the end of what you're writing
const loneEmoji = computed(() => bigEmojiCount(text.value) == 1 ? text.value.trim() : '😊')

function addFace(face) {
  putInDraft(addToDraft(text.value, face))
}

function addArms(arms) {
  putInDraft(withArms(text.value, arms))
}

function putInDraft(value) {
  if(value.length > MAX_TEXT) return showToast("That doesn't fit in this message.")
  text.value = value
  sendAsOpen.value = false
  nextTick(() => {
    const box = textarea.value
    if(!box) return
    box.focus()
    box.setSelectionRange(value.length, value.length)
  })
}

// How many emoji a message shows big, 0 for a normal bubble. TNT keeps its
// bubble so the fuse has somewhere to burn.
function bigOf(message) {
  return message.expires ? 0 : bigEmojiCount(message.text)
}

// Where a snail is on its way across, 0 to 100
function snailProgress(message) {
  return Math.min(100, Math.max(0, (clock.value - message.t) / SNAIL_DELAY * 100))
}

function fuseLabel(seconds) {
  if(seconds >= 3600) return Math.round(seconds / 3600) + 'h'
  if(seconds >= 60 && seconds % 60 == 0) return seconds / 60 + 'm'
  return seconds + 's'
}

function fuseLeft(message) {
  const left = Math.max(0, message.expires - clock.value)
  if(left >= 3600) return Math.ceil(left / 3600) + 'h'
  const minutes = Math.floor(left / 60)
  return minutes + ':' + String(left % 60).padStart(2, '0')
}

// Blows up the TNT whose fuse has burnt down.
function blowUp(now) {
  const places = new Map()
  for(const message of conversation.messages) {
    if(message.expires && message.expires <= now) {
      const bubble = bubbleOf(message.id)
      if(bubble) places.set(message.id, centerOf(bubble))
    }
  }
  const gone = explode(conversation, now)
  if(!gone.length) return
  version.value++
  if(!fx) return
  for(const message of gone) {
    const place = places.get(message.id)
    if(!place) continue
    fx.burst({ x: place.x, y: place.y, size: 170, color: '#ffb23e', spikes: 13 })
    fx.particles({ x: place.x, y: place.y, items: ['💥', '🔥', '✨', '💨'], count: 14, size: 30, speed: 520, spread: Math.PI * 2 })
    fx.lettering({ x: place.x, y: place.y - 20, text: 'BOOM!', size: 52, tilt: -6, color: '#ff8a3d' })
  }
  if(places.size) shake(roomElement.value, 14)
}

// Chalkboard

function onStroke(stroke) {
  if(strokes.value.some(known => known.id == stroke.id)) return
  if(loaded.value) freshStrokes.add(stroke.id)
  strokes.value = [...strokes.value, stroke]
  if(stroke.who) connection.loadProfiles([stroke.who])
}

async function toggleDrawing() {
  if(drawing.value) {
    drawing.value = false
    return
  }
  if(!viewer.value) return showToast('Log in to scribble.')
  const ready = await getReady(true)
  if(!ready || !ready.pass) return showToast("Couldn't get ready to draw. Try again?")
  drawing.value = true
  boardOpen.value = false
  backdropsOpen.value = false
  aiming.value = null
  picking.value = null
  analytics.track('chat-scribble', { what: 'draw' })
}

async function sendStroke(points, wipe = false) {
  if(!me || !me.pass) return
  const outer = strokeEvent(room, me, wipe ? { wipe: true } : { color: chalk.value, width: thickness.value, points })
  const stroke = readStroke(room, outer)
  if(!stroke) return
  freshStrokes.add(stroke.id)
  onStroke(stroke)

  const accepted = await connection.publish(outer)
  if(accepted == 0) {
    strokes.value = strokes.value.filter(known => known.id != stroke.id)
    showToast(wipe ? "Couldn't reach any relay to wipe the board." : "Couldn't reach any relay. That line didn't make it.")
  }
}

// Wiping is for everyone, so it takes two taps
function wipeBoard() {
  if(!wipeArmed.value) {
    wipeArmed.value = true
    clearTimeout(wipeTimer)
    wipeTimer = setTimeout(() => { wipeArmed.value = false }, 3000)
    return
  }
  wipeArmed.value = false
  sendStroke(null, true)
  analytics.track('chat-scribble', { what: 'wipe' })
  if(fx && roomElement.value) {
    const rect = roomElement.value.getBoundingClientRect()
    fx.lettering({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, text: 'swoosh!', size: 48, tilt: -4, color: '#8ad8ff' })
  }
}

// Soundboard

async function toggleBoard() {
  if(boardOpen.value) {
    boardOpen.value = false
    return
  }
  if(!viewer.value) return showToast('Log in to use the soundboard.')
  boardOpen.value = true
  drawing.value = false
  backdropsOpen.value = false
  aiming.value = null
  // Sounds go out with your pass; with an extension this asks once
  const ready = await getReady(true)
  if(!ready || !ready.pass) {
    boardOpen.value = false
    showToast("Couldn't get the soundboard ready. Try again?")
  }
}

function playToRoom(name, event) {
  if(!me || !me.pass || !myLimiter('me')) return
  showSound(name, event && event.currentTarget)
  signal(soundState(name))
  analytics.track('chat-sound', { sound: name })
}

function hearSound(name, who) {
  showSound(name, null)
  const face = roomElement.value && roomElement.value.querySelector(`.here .face[data-who="${who}"]`)
  if(face) wobble(face)
}

// Plays it here, with the word slapped on the screen
function showSound(name, from) {
  const sound = soundNamed(name)
  if(!sound) return
  playSound(name)
  if(!fx || !roomElement.value) return
  let x, y
  if(from) {
    ({ x, y } = centerOf(from))
    y -= 40
  } else {
    const rect = roomElement.value.getBoundingClientRect()
    x = rect.left + rect.width * (0.3 + Math.random() * 0.4)
    y = rect.top + rect.height * (0.3 + Math.random() * 0.2)
  }
  fx.lettering({ x, y, text: sound.emoji + ' ' + sound.word, size: 38, tilt: Math.round((Math.random() - 0.5) * 16), color: '#ffe08a' })
}

// Backdrops

function toggleBackdrops() {
  backdropsOpen.value = !backdropsOpen.value
  if(backdropsOpen.value) {
    boardOpen.value = false
    drawing.value = false
    aiming.value = null
  }
}

async function pickBackdrop(name) {
  if(busy.value || !viewer.value || name == backdropName.value) return
  busy.value = true
  let inner
  try {
    inner = await sign(backdropTemplate(room, name))
  } catch(error) {
    busy.value = false
    showToast(problemText(error.message))
    return
  }
  busy.value = false

  const before = conversation.backdrop
  if(addInner(conversation, inner) != 'backdrop') return
  version.value++
  analytics.track('chat-backdrop', { backdrop: name })
  if(fx && roomElement.value) {
    const rect = roomElement.value.getBoundingClientRect()
    const picked = backdropNamed(name)
    fx.lettering({ x: rect.left + rect.width / 2, y: rect.top + rect.height * 0.45, text: picked.emoji + ' ' + picked.label + '!', size: 40, tilt: -5, color: '#ffe08a' })
  }

  const accepted = await connection.publish(wrap(room, inner))
  if(accepted == 0) {
    if(conversation.backdrop && conversation.backdrop.id == inner.id) conversation.backdrop = before
    version.value++
    showToast(problemText('no-relay'))
  }
}

// Throwing things

async function aimAt(pubkey) {
  if(aiming.value == pubkey) {
    aiming.value = null
    return
  }
  if(!viewer.value) return showToast('Log in to throw things.')
  aiming.value = pubkey
  boardOpen.value = false
  backdropsOpen.value = false
  drawing.value = false
  picking.value = null
  // Throws go out with your pass, like sounds
  const ready = await getReady(true)
  if(!ready || !ready.pass) {
    aiming.value = null
    showToast("Couldn't get ready to throw. Try again?")
  }
}

// Whoever you're aiming at has left: nothing to throw at
watch(here, value => {
  if(aiming.value && !value.people.includes(aiming.value)) aiming.value = null
})

function throwAt(name, event) {
  const target = aiming.value
  if(!target || !me || !me.pass || !myThrowLimiter('me')) return
  const from = event && event.currentTarget ? centerOf(event.currentTarget) : null
  showThrow(name, viewer.value, target, from)
  signal(throwState(name, target))
  analytics.track('chat-throw', { thing: name })
}

// Someone's face in the row of who's here, or the row if theirs isn't shown
function faceOf(who) {
  if(!roomElement.value) return null
  return roomElement.value.querySelector(`.here .face[data-who="${who}"]`) || roomElement.value.querySelector('.here .faces')
}

// Something flies from the thrower to the target and lands. Thrown at you,
// it lands on your screen; at someone else, on their face.
function showThrow(name, who, target, from) {
  const thing = thingNamed(name)
  if(!thing) return
  const atMe = target == viewer.value
  const face = atMe ? null : faceOf(target)
  if(!atMe && !face) return

  const width = window.innerWidth
  const height = window.innerHeight
  let start = from
  if(!start) {
    const throwerFace = who != viewer.value && roomElement.value && roomElement.value.querySelector(`.here .face[data-who="${who}"]`)
    start = throwerFace ? centerOf(throwerFace) : { x: Math.random() < 0.5 ? -40 : width + 40, y: height * (0.5 + Math.random() * 0.3) }
  }
  const end = atMe
    ? { x: width * (0.3 + Math.random() * 0.4), y: height * (0.3 + Math.random() * 0.3) }
    : centerOf(face)

  const land = () => {
    playSound(thing.splat ? 'splat' : 'sparkle')
    if(atMe) return hitMe(thing, who, end)
    if(fx) {
      if(thing.splat) fx.splat({ ...end, size: 54, color: thing.splat, stay: 500 })
      else fx.particles({ ...end, items: thing.bits, count: 6, size: 18, speed: 260 })
    }
    if(face) wobble(face)
  }

  if(!fx) return land()
  playSound('whoosh')
  fx.fly({
    from: start,
    to: end,
    emoji: thing.emoji,
    size: atMe ? 64 : 34,
    duration: atMe ? 650 : 560,
    lift: atMe ? 160 : 110,
    spin: (end.x > start.x ? 1 : -1) * 540,
    onArrive: land
  })
}

function hitMe(thing, who, { x, y }) {
  const name = profileOf(who).name
  if(!fx || reducedMotion()) return showToast(`${name} threw ${thing.label.toLowerCase() == 'confetti' ? 'confetti' : 'a ' + thing.label.toLowerCase()} at you ${thing.emoji}`)
  if(thing.splat) {
    fx.splat({ x, y, size: Math.min(window.innerWidth, 520) * 0.75, color: thing.splat, stay: 1800 })
    shake(roomElement.value, 12)
  } else {
    fx.particles({ x, y, items: thing.bits, count: 22, size: 40, speed: 600, spread: Math.PI * 2 })
    fx.burst({ x, y, size: 150, color: '#ff9ad5' })
  }
  fx.lettering({ x, y: y - 40, text: thing.word, size: 52, tilt: -8, color: thing.splat ? '#ffe08a' : '#ff9ad5' })
  fx.lettering({ x, y: y + 50, text: 'from ' + name, size: 24, tilt: 4, color: 'white', rise: 10 })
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
  try {
    pickLook(localStorage.getItem(LOOK_STORAGE) || 'classic')
  } catch(error) {
    // Classic it is
  }
  rememberRoom(props.code)
  connection = connectRoom(room, { onInner, onLoaded, onProfile: storeProfile, onSignal, onStroke })
  if(viewer.value) connection.loadProfiles([viewer.value])

  getReady(false).then(() => signal('here'))
  heartbeat = setInterval(() => signal('here'), HEARTBEAT * 1000)
  ticker = setInterval(() => {
    clock.value = Math.floor(Date.now() / 1000)
    blowUp(clock.value)
    if(coming.value.some(message => arrivalOf(message) <= clock.value)) {
      const stick = isNearBottom()
      arrivals.value++
      if(stick) scrollToBottom()
    }
  }, 1000)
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
  clearInterval(chargeTimer)
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', onPageHide)
  signal('gone', true)
  if(connection) connection.close()
})
</script>

<template>
  <div ref="roomElement" class="chat-room" :class="{ '-drawing': drawing }">
    <ChatBackdrop :name="backdropName" />
    <ChatScribble
      :strokes="shownStrokes"
      :fresh="freshStrokes"
      :drawing="drawing"
      :color="chalk"
      :width="thickness"
      :now="minute"
      @stroke="sendStroke"
    />

    <div class="bar">
      <button v-squash class="back" aria-label="All rooms" title="All rooms" @click="emit('leave')">‹</button>
      <div class="title">
        <h1>
          <button
            class="name"
            :aria-expanded="backdropsOpen"
            title="Change the backdrop, for everyone"
            @click="toggleBackdrops"
          ><span class="words">{{ roomName || (loaded ? 'Unnamed room' : '…') }}</span><span class="paint" aria-hidden="true">🎨</span></button>
        </h1>
        <div v-if="hereText" class="here">
          <span class="faces">
            <button
              v-for="pubkey in here.people.slice(0, 5)"
              :key="pubkey"
              v-face
              class="face"
              :class="{ '-aimed': aiming == pubkey }"
              :data-who="pubkey"
              :disabled="!viewer"
              :aria-pressed="aiming == pubkey"
              :aria-label="'Throw something at ' + profileOf(pubkey).name"
              :title="viewer ? 'Throw something at ' + profileOf(pubkey).name : profileOf(pubkey).name"
              @click="aimAt(pubkey)"
            >
              <img v-if="profileOf(pubkey).picture" :src="profileOf(pubkey).picture" alt="" referrerpolicy="no-referrer">
            </button>
          </span>
          <span class="dot" aria-hidden="true" />
          <span class="words">{{ hereText }}</span>
        </div>
      </div>
      <button
        v-squash
        class="draw"
        :class="{ '-on': drawing }"
        :aria-pressed="drawing"
        :title="drawing ? 'Done scribbling' : 'Scribble on the sky, for everyone'"
        aria-label="Scribble"
        @click="toggleDrawing"
      >✏️</button>
      <button
        ref="boardButton"
        v-squash
        class="board"
        :class="{ '-on': boardOpen }"
        :aria-expanded="boardOpen"
        title="Soundboard: sounds everyone here hears"
        aria-label="Soundboard"
        @click="toggleBoard"
      >🎛️</button>
      <button ref="inviteButton" v-squash class="invite" aria-label="Invite: copy the room's link" @click="copyLink">
        <span class="icon" aria-hidden="true">{{ copied ? '✅' : '🔗' }}</span>
        <span class="words">{{ copied ? 'Link copied' : 'Invite' }}</span>
      </button>
      <button
        v-squash
        class="mute"
        :aria-label="muted ? 'Turn sound on' : 'Turn sound off'"
        :title="muted ? 'Sound off' : 'Sound on'"
        @click="toggleMute"
      >{{ muted ? '🔇' : '🔊' }}</button>
    </div>

    <div v-if="backdropsOpen" class="backdrops" role="group" aria-label="Backdrop">
      <div class="heading">
        <span>Backdrop, for everyone here</span>
        <span v-if="backdrop" class="by">picked by {{ backdrop.pubkey == viewer ? 'you' : profileOf(backdrop.pubkey).name }}</span>
      </div>
      <div class="choices">
        <button
          v-for="choice in BACKDROPS"
          :key="choice.name"
          v-squash
          :class="['-' + choice.name, { '-on': backdropName == choice.name }]"
          :aria-pressed="backdropName == choice.name"
          :disabled="!viewer || busy"
          @click="pickBackdrop(choice.name)"
        >
          <span class="emoji">{{ choice.emoji }}</span>
          <span class="label">{{ choice.label }}</span>
        </button>
      </div>
      <p v-if="!viewer" class="note">Log in to change it.</p>
    </div>

    <div v-if="boardOpen" class="soundboard" role="group" aria-label="Soundboard">
      <button
        v-for="sound in SOUNDS"
        :key="sound.name"
        v-squash
        :title="sound.label + ', for everyone here'"
        @click="playToRoom(sound.name, $event)"
      >
        <span class="emoji">{{ sound.emoji }}</span>
        <span class="label">{{ sound.label }}</span>
      </button>
    </div>

    <div v-if="aiming" class="throw-menu" role="group" :aria-label="'Throw at ' + profileOf(aiming).name">
      <span class="at">
        <span class="face"><img v-if="profileOf(aiming).picture" :src="profileOf(aiming).picture" alt="" referrerpolicy="no-referrer"></span>
        <span class="words">Throw at {{ profileOf(aiming).name }}</span>
      </span>
      <span class="things">
        <button
          v-for="thing in THINGS"
          :key="thing.name"
          v-squash
          :title="'Throw ' + (thing.name == 'confetti' ? 'confetti' : 'a ' + thing.label.toLowerCase()) + ' at ' + profileOf(aiming).name"
          :aria-label="thing.label"
          @click="throwAt(thing.name, $event)"
        >{{ thing.emoji }}</button>
      </span>
      <button v-squash class="close" aria-label="Done throwing" @click="aiming = null">✕</button>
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
                  v-arrive="arrival(message)"
                  class="bubble"
                  :class="[bigOf(message) ? '-big -big' + bigOf(message) : '-look-' + message.look, { '-pending': message.pending, '-tnt': message.expires, '-sizzle': message.expires && message.expires - clock <= 10, '-picking': picking == message.id }]"
                  :data-id="message.id"
                  @click="togglePicker(message)"
                >
                  <span v-if="message.font == 'wave' && !bigOf(message)" class="words -font-wave"><template v-for="(word, w) in wordsOf(message.text)" :key="w"><template v-if="word.space">{{ word.space }}</template><span v-else class="word"><span v-for="(letter, l) in word.letters" :key="l" class="letter" :style="{ '--i': (word.start + l) % 24 }">{{ letter }}</span></span></template></span>
                  <span v-else class="words" :class="bigOf(message) ? null : '-font-' + message.font">{{ message.text }}</span>
                  <span v-if="message.expires" class="fuse" :title="'Blows up at ' + timeOf(message.expires)">💣 {{ fuseLeft(message) }}</span>
                </div>
                <div v-if="picking == message.id" class="picker" role="group" aria-label="React">
                  <button
                    v-for="emoji in REACTIONS"
                    :key="emoji"
                    :class="{ '-charging': charge && charge.emoji == emoji }"
                    :style="charge && charge.emoji == emoji ? { '--charge': charge.size } : null"
                    :aria-label="'React with ' + emoji"
                    title="Tap to react, hold to make it bigger"
                    @pointerdown.prevent="startCharge(emoji)"
                    @pointerup="releaseCharge(message)"
                    @pointerleave="stopCharge"
                    @keydown.enter.prevent="react(message, emoji)"
                    @keydown.space.prevent="react(message, emoji)"
                  >{{ emoji }}</button>
                </div>
                <div v-if="reactionsOf(conversation, message.id, viewer).length" class="reactions">
                  <button
                    v-for="reaction in reactionsOf(conversation, message.id, viewer)"
                    :key="reaction.emoji"
                    v-squash
                    class="chip"
                    :class="['-size' + reaction.size, { '-mine': reaction.mine }]"
                    :title="reaction.people.map(pubkey => profileOf(pubkey).name).join(', ')"
                    :disabled="!viewer || reaction.mine || busy"
                    @click="react(message, reaction.emoji)"
                  >{{ reaction.emoji }} <span>{{ reaction.count }}</span></button>
                </div>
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

    <div v-if="drawing" class="draw-tools" role="toolbar" aria-label="Chalk">
      <span class="group">
        <button
          v-for="(color, index) in COLORS"
          :key="color"
          v-squash
          class="swatch"
          :class="{ '-on': chalk == index }"
          :style="{ '--swatch': color }"
          :aria-label="'Chalk color ' + (index + 1)"
          :aria-pressed="chalk == index"
          @click="chalk = index"
        />
      </span>
      <span class="group">
        <button
          v-for="(width, index) in WIDTHS"
          :key="width"
          v-squash
          class="thickness"
          :class="{ '-on': thickness == index }"
          :style="{ '--dot': (6 + index * 6) + 'px' }"
          :aria-label="['Thin', 'Medium', 'Thick'][index]"
          :aria-pressed="thickness == index"
          @click="thickness = index"
        />
        <button v-squash class="wipe" :class="{ '-armed': wipeArmed }" title="Wipe the board, for everyone" @click="wipeBoard">{{ wipeArmed ? 'Wipe all?' : '🧽' }}</button>
        <button v-squash class="done" @click="drawing = false">Done</button>
      </span>
    </div>

    <div v-if="coming.length" class="deliveries" aria-live="polite">
      <div
        v-for="message in coming"
        :key="message.id"
        class="snail"
        :style="{ left: `calc(${snailProgress(message)}% - ${snailProgress(message) * 0.7}px)` }"
        :title="`A letter from ${profileOf(message.pubkey).name}, by snail`"
      >
        <span class="letter" aria-hidden="true">✉️</span>
        <span class="body" aria-hidden="true">🐌</span>
        <span class="from">
          <img v-if="profileOf(message.pubkey).picture" :src="profileOf(message.pubkey).picture" alt="" referrerpolicy="no-referrer">
        </span>
        <span class="visually-hidden">A letter from {{ profileOf(message.pubkey).name }} is on its way by snail</span>
      </div>
    </div>

    <div v-if="loaded && !drawing" class="pet-spot">
      <ChatPet ref="petRef" :pet="pet" :stage="petStage" :mood="petMood" :food="food" :loaded="loaded" />
    </div>

    <div v-if="sendAsOpen && viewer && !drawing" class="send-as">
      <div class="row" role="group" aria-label="Send by">
        <button
          v-for="option in CARRIERS"
          :key="option.label"
          v-squash
          :class="{ '-on': carrier == option.by }"
          :aria-pressed="carrier == option.by"
          @click="carrier = option.by"
        ><span class="emoji">{{ option.emoji }}</span>{{ option.label }}</button>
      </div>
      <div class="row" role="group" aria-label="TNT">
        <button v-squash :class="{ '-on': !fuse }" :aria-pressed="!fuse" @click="fuse = 0"><span class="emoji">🧯</span>No TNT</button>
        <button
          v-for="seconds in FUSES"
          :key="seconds"
          v-squash
          :class="{ '-on': fuse == seconds }"
          :aria-pressed="fuse == seconds"
          @click="fuse = seconds"
        ><span class="emoji">💣</span>{{ fuseLabel(seconds) }}</button>
      </div>
      <div class="row fonts" role="group" aria-label="Text">
        <button
          v-for="value in FONTS"
          :key="value"
          v-squash
          :class="{ '-on': font == value }"
          :aria-pressed="font == value"
          :title="value == 'plain' ? 'Plain text' : FONT_NAMES[value] + ' text, for the next message'"
          @click="font = value"
        ><span class="sample" :class="'-font-' + value">Aa</span>{{ FONT_NAMES[value] }}</button>
      </div>
      <div class="row faces" role="group" aria-label="Kaomoji">
        <button
          v-for="face in KAOMOJI"
          :key="face"
          v-squash
          :title="'Add ' + face"
          @click="addFace(face)"
        >{{ face }}</button>
      </div>
      <div class="row faces" role="group" aria-label="Arms around an emoji">
        <button
          v-for="arms in ARMS"
          :key="arms.join('')"
          v-squash
          :title="'Add ' + arms[0] + loneEmoji + arms[1]"
          @click="addArms(arms)"
        >{{ arms[0] }}{{ loneEmoji }}{{ arms[1] }}</button>
      </div>
      <div class="row looks" role="group" aria-label="Your bubbles">
        <button
          v-for="value in LOOKS"
          :key="value"
          v-squash
          class="look"
          :class="{ '-on': look == value }"
          :aria-pressed="look == value"
          :title="LOOK_NAMES[value] + ' bubbles, until you change it'"
          @click="pickLook(value)"
        ><span class="sample" :class="'-look-' + value">Aa</span>{{ LOOK_NAMES[value] }}</button>
      </div>
    </div>

    <div v-if="!drawing" class="composer">
      <template v-if="viewer">
        <button ref="quickButton" v-squash class="quick" :disabled="busy" :title="night ? 'Say gn' : 'Say gm'" @click="send(night ? 'gn 🌙' : 'gm ☀️')">{{ night ? '🌙' : '☀️' }}</button>
        <button
          v-squash
          class="tnt"
          :class="{ '-armed': fuse || carrier || font != 'plain' }"
          :aria-expanded="sendAsOpen"
          :aria-label="sendAsText ? 'Send as: ' + sendAsText + '. Change' : 'Kaomoji, bubbles, animals and TNT'"
          :title="sendAsText || 'Kaomoji, bubbles, animals and TNT'"
          @click="sendAsOpen = !sendAsOpen"
        >{{ sendAsLabel }}</button>
        <textarea
          ref="textarea"
          v-model="text"
          :class="'-font-' + font"
          rows="1"
          :maxlength="MAX_TEXT"
          :placeholder="sendAsText || 'Say something'"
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

// The bubble looks, for bubbles and the samples in the menu
// How the words are written, for bubbles, the samples in the menu and the
// box you write in (which keeps its background, so no rainbow there)
@mixin text-fonts($painted: true) {
  &.-font-shout {
    font-family: 'PoetsenOne', sans-serif;
    font-size: 1.25em;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  &.-font-whisper {
    font-size: 0.85em;
    font-style: italic;
    letter-spacing: 0.05em;
    text-transform: lowercase;
    color: color-mix(in srgb, currentColor 65%, transparent);
  }

  &.-font-wave {
    .word {
      white-space: nowrap;
    }

    .letter {
      display: inline-block;
      animation: wave 1.8s ease-in-out infinite;
      animation-delay: calc(var(--i) * 70ms);
    }
  }

  @if $painted {
    &.-font-rainbow {
      font-weight: 800;
      color: transparent;
      background: linear-gradient(90deg, #e2462c, #f08a00, #2a9d3a, #1f7ae0, #8a3ffc, #e2462c) 0 0 / 200% 100%;
      -webkit-background-clip: text;
      background-clip: text;
      text-shadow: none; // a glow would show through the clipped letters
      animation: rainbow 4s linear infinite;
    }
  }

  &.-font-mono {
    font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
    font-size: 0.92em;
  }

  &.-font-fancy {
    font-family: 'Snell Roundhand', 'Apple Chancery', 'Segoe Script', 'Brush Script MT', cursive;
    font-size: 1.3em;
    line-height: 1.15;
  }

  @media (prefers-reduced-motion: reduce) {
    &.-font-wave .letter, &.-font-rainbow {
      animation: none;
    }
  }
}

@keyframes wave {
  0%, 60%, 100% {
    transform: translateY(0);
  }

  30% {
    transform: translateY(-0.3em);
  }
}

@keyframes rainbow {
  to {
    background-position: -200% 0;
  }
}

@mixin bubble-looks {
  &.-look-comic {
    font-family: 'PoetsenOne';
    color: #1a1a2e;
    background:
      radial-gradient(rgba(26, 26, 46, 0.12) 1.2px, transparent 1.4px) 0 0 / 7px 7px,
      white;
    border: 3px solid #1a1a2e;
    box-shadow: 4px 4px 0 #1a1a2e;
    rotate: -1deg;
  }

  &.-look-neon {
    color: white;
    background: rgba(12, 8, 34, 0.88);
    border: 2px solid #ff5ad8;
    box-shadow: 0 0 12px rgba(255, 90, 216, 0.8), inset 0 0 10px rgba(255, 90, 216, 0.45);
    text-shadow: 0 0 6px #ff9ae8;
  }

  &.-look-sticky {
    position: relative;
    color: #4a3a00;
    background: linear-gradient(180deg, #fff59a, #ffe95c);
    border-radius: 3px;
    box-shadow: 0 8px 14px rgba(0, 0, 0, 0.25);
    rotate: 1.2deg;

    &::before {
      content: '';
      position: absolute;
      top: -8px;
      left: 50%;
      width: 42px;
      height: 14px;
      margin-left: -21px;
      background: rgba(255, 255, 255, 0.55);
      rotate: -4deg;
    }
  }

  &.-look-holo {
    color: #2a1a4a;
    background: linear-gradient(120deg, #ffd6f5, #c9f2ff, #d9ffd6, #fff3c4, #ffd6f5) 0 50% / 300% 300%;
    border: 1px solid rgba(255, 255, 255, 0.9);
    box-shadow: 0 4px 18px rgba(201, 242, 255, 0.5);
    animation: holo-shift 6s linear infinite;

    @media (prefers-reduced-motion: reduce) {
      animation: none;
    }
  }

  &.-look-pixel {
    margin: 4px;
    border-radius: 0;
    font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace;
    color: #1a1a2e;
    background: white;
    box-shadow: 4px 0 0 #1a1a2e, -4px 0 0 #1a1a2e, 0 4px 0 #1a1a2e, 0 -4px 0 #1a1a2e, 4px 4px 0 4px rgba(26, 26, 46, 0.35);
  }
}

@keyframes holo-shift {
  to {
    background-position: 300% 50%;
  }
}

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

  > .bar, > .chat-player, > .messages, > .composer, > .draw-tools, > .soundboard, > .backdrops, > .deliveries, > .send-as {
    position: relative;
    z-index: 1;
  }

  > .send-as {
    z-index: 3;
  }

  // The pet sits beside the box you write in, or just above it on narrow
  // screens, where the messages make room for it
  > .pet-spot {
    position: absolute;
    z-index: 2;
    right: 12px;
    bottom: 84px;

    @media (min-width: 1000px) {
      right: calc(50% - 380px - 90px);
      bottom: 14px;
    }
  }

  @media (max-width: 999px) {
    > .messages .inner {
      padding-bottom: 72px;
    }
  }

  // The bar stays usable over the chalkboard
  &.-drawing > .bar {
    z-index: 4;
  }

  // While drawing, the conversation steps back
  &.-drawing > .messages, &.-drawing > .chat-player {
    opacity: 0.35;
    transition: opacity 200ms $ease;
  }

  .deliveries {
    height: 40px;
    width: calc(100% - 30px);
    max-width: 730px;
    margin: 0 auto;

    .snail {
      position: absolute;
      bottom: 0;
      display: flex;
      align-items: flex-end;
      transition: left 1s linear;

      .body {
        display: inline-block;
        font-size: 30px;
        line-height: 1;
        transform: scaleX(-1);
      }

      .letter {
        position: absolute;
        left: 4px;
        top: -12px;
        font-size: 16px;
        transform: rotate(-12deg);
      }

      .from {
        width: 18px;
        height: 18px;
        margin-left: -4px;
        border-radius: 50%;
        overflow: hidden;
        background: linear-gradient(135deg, #8a7ad8, #4a3f8a);

        img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
      }
    }

    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
    }
  }

  .send-as .looks {
    .look {
      gap: 8px;
      padding-left: 6px;
    }

    .sample {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 24px;
      border-radius: 12px;
      font-size: 12px;
      font-weight: 800;
      color: #1a1a2e;
      background: rgba(255, 255, 255, 0.92);

      @include bubble-looks;
    }
  }

  .send-as {
    z-index: 4;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: calc(100% - 30px);
    max-width: 730px;
    margin: 0 auto;
    padding: 8px;
    border-radius: 20px;
    background: rgba(8, 10, 32, 0.6);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    button {
      display: flex;
      align-items: center;
      gap: 6px;
      height: 36px;
      padding: 0 12px;
      border: 0;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      color: white;
      background: rgba(255, 255, 255, 0.1);
      cursor: pointer;

      &.-on {
        color: #4a2600;
        background: linear-gradient(180deg, #ffe08a, #ffb23e);
      }
    }

    .emoji {
      font-size: 18px;
    }

    .fonts .sample {
      min-width: 22px;
      font-size: 15px;
      text-align: center;

      @include text-fonts;
    }

    // Kaomoji and text styles scroll sideways instead of piling up
    .faces, .fonts {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;

      button {
        flex-shrink: 0;
        font-weight: 500;
        white-space: nowrap;
      }
    }
  }

  .backdrops {
    z-index: 4;
    width: calc(100% - 30px);
    max-width: 730px;
    margin: 0 auto 8px auto;
    padding: 10px;
    border-radius: 20px;
    background: rgba(8, 10, 32, 0.65);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);

    .heading {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 0 4px 8px 4px;
      font-size: 13px;
      font-weight: 700;

      .by {
        opacity: 0.7;
        font-weight: 600;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
    }

    .choices {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
    }

    button {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 10px 4px 8px 4px;
      border: 0;
      border-radius: 14px;
      color: white;
      cursor: pointer;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.15);

      // A taste of each backdrop
      &.-sky { background: linear-gradient(180deg, #5d8fc9, #c9e1d0); }
      &.-sunset { background: linear-gradient(180deg, #4a1466, #ff7b5c 70%, #2a0b3d 70%); }
      &.-space { background: radial-gradient(circle at 75% 35%, #e2667d 12%, transparent 13%), #120a2a; }
      &.-ocean { background: linear-gradient(180deg, #2ab3d6, #063f6b); }
      &.-comic { background: repeating-conic-gradient(from 0deg at 50% 50%, #ffd23f 0deg 10deg, #ff9a1f 10deg 20deg); }
      &.-candy { background: radial-gradient(circle, rgba(255, 255, 255, 0.45) 4px, transparent 5px) 0 0 / 16px 16px, linear-gradient(160deg, #ff7ac0, #c77dff); }
      &.-lava { background: radial-gradient(circle at 30% 70%, #ff5a3d 18%, transparent 40%), radial-gradient(circle at 70% 30%, #ffcf5c 12%, transparent 35%), #2b0f3a; }
      &.-disco { background: conic-gradient(from 160deg at 50% 0%, transparent, rgba(255, 60, 200, 0.6) 10deg, transparent 20deg, rgba(60, 200, 255, 0.6) 30deg, transparent 40deg), #120a24; }

      &.-on {
        box-shadow: 0 0 0 3px #ffe08a, 0 0 12px rgba(255, 224, 138, 0.6);
      }

      &:disabled {
        cursor: default;
      }

      &:disabled:not(.-on) {
        filter: saturate(0.6);
      }
    }

    .emoji {
      font-size: 24px;
      line-height: 1.1;
    }

    .label {
      font-size: 11px;
      font-weight: 800;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }

    .note {
      margin: 8px 4px 0 4px;
      font-size: 12px;
      opacity: 0.8;
    }
  }

  .soundboard {
    z-index: 4;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    width: calc(100% - 30px);
    max-width: 730px;
    margin: 0 auto 8px auto;
    padding: 8px;
    border-radius: 20px;
    background: rgba(8, 10, 32, 0.6);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);

    button {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 8px 4px;
      border: 0;
      border-radius: 14px;
      color: white;
      background: rgba(255, 255, 255, 0.1);
      cursor: pointer;

      &:hover {
        background: rgba(255, 255, 255, 0.2);
      }
    }

    .emoji {
      font-size: 26px;
      line-height: 1.1;
    }

    .label {
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
  }

  .throw-menu {
    position: relative;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 8px;
    width: calc(100% - 30px);
    max-width: 730px;
    margin: 0 auto 8px auto;
    padding: 6px 6px 6px 10px;
    border-radius: 20px;
    background: rgba(8, 10, 32, 0.6);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);

    .at {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex-shrink: 1;
      font-size: 13px;
      font-weight: 700;

      .face {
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

      .words {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
    }

    .things {
      display: flex;
      gap: 4px;
      margin-left: auto;
    }

    button {
      width: 42px;
      height: 42px;
      border: 0;
      border-radius: 14px;
      font-size: 24px;
      line-height: 1;
      color: white;
      background: rgba(255, 255, 255, 0.1);
      cursor: pointer;

      &:hover {
        background: rgba(255, 255, 255, 0.2);
      }
    }

    .close {
      width: 32px;
      height: 32px;
      flex-shrink: 0;
      font-size: 14px;
      border-radius: 50%;
    }

    @media (max-width: 480px) {
      .at .words {
        display: none;
      }

      button {
        width: 38px;
        height: 38px;
        font-size: 21px;
      }
    }
  }

  .draw-tools {
    z-index: 4;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px 18px;
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
    padding: 10px 15px 18px 15px;

    button {
      flex-shrink: 0;
      border: 0;
      cursor: pointer;
    }

    .swatch, .thickness {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: rgba(8, 10, 32, 0.55);
      box-shadow: inset 0 0 0 2px transparent;

      &.-on {
        box-shadow: inset 0 0 0 3px white;
      }
    }

    .swatch {
      background: var(--swatch);
      box-shadow: inset 0 0 0 3px rgba(8, 10, 32, 0.35);

      &.-on {
        box-shadow: inset 0 0 0 3px rgba(8, 10, 32, 0.35), 0 0 0 3px white;
      }
    }

    .thickness {
      position: relative;

      &::after {
        content: '';
        position: absolute;
        left: 50%;
        top: 50%;
        width: var(--dot);
        height: var(--dot);
        border-radius: 50%;
        background: white;
        transform: translate(-50%, -50%);
      }
    }

    .group {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .wipe, .done {
      height: 40px;
      padding: 0 16px;
      border-radius: 999px;
      font-size: 15px;
      font-weight: 800;
      color: white;
      background: rgba(8, 10, 32, 0.55);

      &.-armed {
        background: #e2462c;
      }
    }

    .done {
      color: #4a2600;
      background: linear-gradient(180deg, #ffe08a, #ffb23e);
    }
  }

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

      // The name is a button: it opens the backdrops
      .name {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 100%;
        height: auto;
        padding: 0;
        font: inherit;
        color: inherit;
        background: none;
        text-shadow: inherit;

        &:hover {
          background: none;

          .paint {
            opacity: 1;
            transform: rotate(-12deg) scale(1.15);
          }
        }

        .words {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        .paint {
          flex-shrink: 0;
          font-size: 0.6em;
          opacity: 0.75;
          transition: transform 200ms cubic-bezier(0.3, 1.6, 0.5, 1), opacity 150ms;
        }
      }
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

    .draw, .board {
      width: 38px;
      font-size: 16px;

      &.-on {
        background: #ffd45e;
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

      .icon {
        display: none;
      }
    }

    // Room for the name on small screens: icons only, closer together
    @include media-query(small) {
      gap: 6px;

      h1 {
        font-size: 22px;
      }

      .invite {
        width: 38px;
        padding: 0;
        font-size: 16px;

        .icon {
          display: inline;
        }

        .words {
          display: none;
        }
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

    // In the row of who's here, a face is something to throw at
    button.face {
      position: relative;
      padding: 0;
      border: 0;
      overflow: visible;
      cursor: pointer;
      transition: transform 200ms cubic-bezier(0.3, 1.6, 0.5, 1);

      img {
        border-radius: 50%;
      }

      // A bigger target than it looks
      &::after {
        content: '';
        position: absolute;
        inset: -6px -2px;
      }

      &:disabled {
        cursor: default;
      }

      &:not(:disabled):hover, &.-aimed {
        z-index: 1;
        transform: scale(1.25);
      }

      &.-aimed {
        box-shadow: 0 0 0 2px #ffe08a, 0 0 10px #ffe08a;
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
      cursor: pointer;

      &.-pending {
        opacity: 0.6;
      }

      &.-picking {
        box-shadow: 0 0 0 3px rgba(255, 224, 138, 0.9), 0 4px 16px rgba(0, 0, 0, 0.12);
      }

      // TNT: hazard stripes along the edge and a fuse counting down
      &.-tnt {
        border: 3px solid transparent;
        background:
          linear-gradient(rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0.95)) padding-box,
          repeating-linear-gradient(45deg, #2a1a10 0 8px, #ffb23e 8px 16px) border-box;
      }

      &.-sizzle {
        animation: sizzle 120ms infinite;
      }

      .fuse {
        display: inline-block;
        margin-left: 8px;
        padding: 1px 8px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 800;
        white-space: nowrap;
        color: white;
        background: #e2462c;
        vertical-align: 1px;
      }
    }

    .picker {
      display: flex;
      gap: 2px;
      padding: 4px;
      border-radius: 999px;
      background: rgba(8, 10, 32, 0.75);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;

      button {
        --charge: 1;
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 50%;
        font-size: 22px;
        line-height: 1;
        background: transparent;
        cursor: pointer;
        transition: transform 200ms cubic-bezier(0.3, 1.6, 0.5, 1), background 150ms $ease;

        &:hover {
          background: rgba(255, 255, 255, 0.15);
        }

        &.-charging {
          transform: scale(calc(1 + (var(--charge) - 1) * 0.45)) translateY(calc((var(--charge) - 1) * -4px));
          background: rgba(255, 224, 138, 0.3);
        }
      }
    }

    .reactions {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin: -2px 4px 2px 4px;

      .chip {
        display: flex;
        align-items: center;
        gap: 4px;
        height: 26px;
        padding: 0 9px;
        border: 0;
        border-radius: 999px;
        font-size: 14px;
        font-weight: 800;
        color: white;
        background: rgba(8, 10, 32, 0.55);
        cursor: pointer;

        span {
          font-size: 12px;
        }

        &:disabled {
          cursor: default;
        }

        &.-mine {
          box-shadow: inset 0 0 0 2px #ffd45e;
        }

        &.-size2 {
          height: 30px;
          font-size: 18px;
        }

        &.-size3 {
          height: 36px;
          font-size: 24px;
          background: linear-gradient(180deg, #ff9ad5, #b05cff);
        }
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

        &.-tnt {
          background:
            linear-gradient(180deg, #ffe7a6, #ffc766) padding-box,
            repeating-linear-gradient(45deg, #2a1a10 0 8px, #ffb23e 8px 16px) border-box;
        }
      }
    }

    // Bubble looks, mine or not. TNT keeps its hazard stripes.
    .bubble:not(.-tnt) {
      @include bubble-looks;
    }

    .bubble .words {
      @include text-fonts;
    }

    // Only a few emoji: no bubble, just the emoji, big
    .bubble.-big {
      padding: 0 2px;
      border: 0;
      border-radius: 0;
      line-height: 1.15;
      background: none;
      box-shadow: none;
      filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.25));

      &.-big1 {
        font-size: 64px;
      }

      &.-big2 {
        font-size: 52px;
      }

      &.-big3 {
        font-size: 44px;
      }

      &.-picking {
        box-shadow: none;
        filter: drop-shadow(0 0 3px #ffe08a) drop-shadow(0 0 8px rgba(255, 224, 138, 0.9));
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

      // A preview of the text style. Stays at 16px so phones don't zoom in.
      @include text-fonts(false);

      &[class] {
        font-size: 16px;
      }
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

    .tnt {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 2px;
      min-width: 48px;
      padding: 0 10px;
      font-size: 20px;
      color: white;
      background: rgba(8, 10, 32, 0.45);

      &.-armed {
        background: #e2462c;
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

    // Room for the words on small screens
    @include media-query(small) {
      gap: 6px;

      .quick, .tnt {
        min-width: 42px;
        width: auto;
        padding: 0 8px;
      }

      .send {
        padding: 0 16px;
      }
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

@keyframes sizzle {
  0%, 100% {
    translate: 0 0;
  }
  25% {
    translate: -1.5px 0.5px;
  }
  75% {
    translate: 1.5px -0.5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .chat-room .group .bubble.-sizzle {
    animation: none;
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
