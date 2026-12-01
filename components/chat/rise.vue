<script setup>
import { ref, computed, watch, inject, onMounted, onBeforeUnmount } from 'vue'
import * as sounds from '@/helpers/gm/sounds.js'
import { peopleText } from '@/helpers/chat/text.js'
import { vSquash, pop, centerOf } from '@/helpers/chat/motion.js'

/*

A gm in the chat: a sun rises over a little horizon, and everyone who says
gm after it piles onto that sun instead of starting a new one. Their faces
gather around it, and the sun grows with every one. A gn is a moon.

Only what happens while you're in the room rises and chimes; history just
sits there.

 */

const props = defineProps({
  block: Object, // { greeting, messages, people }
  fresh: Set, // ids of messages that arrived while you were here
  profileOf: Function,
  viewer: String,
  busy: Boolean,
  last: Boolean // the newest block, the only one a gm can still pile onto
})

const emit = defineEmits(['join'])

const fx = inject('chatFx', null)
const orb = ref(null)
const RISE_MS = 2400
let riseTimer = null

const color = () => props.block.greeting == 'gn' ? '#e6e4ff' : '#ffd45e'

// The big moment: the sun is up.
function shine() {
  if(!fx || !orb.value) return
  const { x, y } = centerOf(orb.value)
  fx.burst({ x, y, size: 150, color: color(), spikes: 14 })
  fx.lettering({ x, y: y - 70, text: props.block.greeting == 'gn' ? 'gn~' : 'gm!', size: 54, color: color(), tilt: -8 })
}

// Someone piled on: their face pops onto the sun with a little impact.
const vLand = {
  mounted(element, { value }) {
    if(!value) return
    pop(element, { from: 0, stiffness: 500, damping: 13 })
    if(!fx) return
    requestAnimationFrame(() => {
      const { x, y } = centerOf(element)
      fx.burst({ x, y, size: 70, color: color(), spikes: 9 })
      fx.lettering({ x: x + 30, y: y - 20, text: props.block.greeting, size: 28, color: color(), tilt: 10, rise: 30 })
    })
  }
}

const moon = computed(() => props.block.greeting == 'gn')
const rising = computed(() => props.fresh.has(props.block.messages[0].id))
const size = computed(() => Math.min(112, 56 + (props.block.people.length - 1) * 12))
const canJoin = computed(() => props.last && props.viewer && !props.block.people.includes(props.viewer))

const sentence = computed(() => {
  const names = props.block.people.map(pubkey => props.profileOf(pubkey).name)
  return `${peopleText(names)} said ${props.block.greeting}`
})

// Messages that say more than just gm, shown under the sun.
const words = computed(() => props.block.messages.filter(message => {
  const plain = message.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  return !['gm', 'gn', 'gmgm', 'goodmorning', 'goodnight', 'gmgn'].includes(plain)
}))

// Where each face sits around the sun.
function spot(index) {
  const count = props.block.people.length
  const angle = Math.PI * (1 + (index + 1) / (count + 1))
  const radius = size.value / 2 + 26
  return { transform: `translate(${Math.cos(angle) * radius}px, ${Math.sin(angle) * radius}px)` }
}

function isFreshPerson(pubkey) {
  return props.block.messages.some(message => message.pubkey == pubkey && props.fresh.has(message.id))
}

onMounted(() => {
  if(!rising.value) return
  riseTimer = setTimeout(shine, RISE_MS - 300)
  if(moon.value) sounds.moonrise()
  else sounds.sunrise()
})

onBeforeUnmount(() => clearTimeout(riseTimer))

watch(() => props.block.people.length, (count, before) => {
  if(count > before) sounds.chime(count, 0.06, moon.value)
})
</script>

<template>
  <div class="chat-rise" :class="{ '-moon': moon, '-rising': rising }" :style="{ '--size': size + 'px' }">
    <div class="scene">
      <div ref="orb" class="orb">
        <div class="light" />
      </div>
      <NuxtLink
        v-for="(pubkey, index) in block.people"
        :key="pubkey"
        v-land="isFreshPerson(pubkey) && (index > 0 || !rising)"
        class="face"
        :style="spot(index)"
        :to="'/' + pubkey"
        :title="profileOf(pubkey).name"
      >
        <img v-if="profileOf(pubkey).picture" :src="profileOf(pubkey).picture" alt="" loading="lazy" referrerpolicy="no-referrer">
      </NuxtLink>
    </div>
    <p class="sentence">{{ sentence }}</p>
    <p v-for="message in words" :key="message.id" class="words">
      <strong>{{ profileOf(message.pubkey).name }}</strong> {{ message.text }}
    </p>
    <button v-if="canJoin" v-squash class="join" :disabled="busy" @click="emit('join')">
      {{ moon ? 'gn back 🌙' : 'gm back ☀️' }}
    </button>
  </div>
</template>

<style scoped lang="scss">

.chat-rise {
  --sun: #ffd45e;
  --sunEdge: #ff9f2e;
  --halo: rgba(255, 200, 90, 0.45);

  align-self: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  max-width: 420px;
  padding: 0 0 16px 0;
  border-radius: 28px;
  overflow: hidden;
  text-align: center;
  background: linear-gradient(180deg, rgba(255, 200, 120, 0.25), rgba(8, 10, 32, 0.45) 75%);
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.18);

  &.-moon {
    --sun: #f6f1da;
    --sunEdge: #cfc7a6;
    --halo: rgba(220, 220, 255, 0.3);
    background: linear-gradient(180deg, rgba(120, 130, 255, 0.22), rgba(8, 10, 32, 0.55) 75%);
  }

  .scene {
    position: relative;
    width: 100%;
    height: 190px;
    display: flex;
    justify-content: center;
    align-items: flex-end;

    // The horizon
    &::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 34px;
      background: rgba(8, 10, 32, 0.55);
      border-radius: 50% 50% 0 0 / 100% 100% 0 0;
    }
  }

  .orb {
    position: absolute;
    left: 50%;
    bottom: 12px;
    width: var(--size);
    height: var(--size);
    border-radius: 50%;
    background: radial-gradient(circle at 40% 35%, #fffbe6, var(--sun) 45%, var(--sunEdge));
    box-shadow: 0 0 50px 12px var(--halo);
    transform: translateX(-50%);
    transition: width 600ms cubic-bezier(0.3, 1.6, 0.5, 1), height 600ms cubic-bezier(0.3, 1.6, 0.5, 1);

    .light {
      position: absolute;
      inset: -40%;
      border-radius: 50%;
      background: radial-gradient(circle, var(--halo), transparent 65%);
    }
  }

  &.-rising .orb {
    animation: rise 2400ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .face {
    position: absolute;
    left: calc(50% - 17px);
    bottom: calc(12px + var(--size) / 2 - 17px);
    transition: transform 500ms cubic-bezier(0.3, 1.4, 0.5, 1), bottom 600ms cubic-bezier(0.3, 1.6, 0.5, 1);
    width: 34px;
    height: 34px;
    border-radius: 50%;
    overflow: hidden;
    z-index: 1;
    border: 2px solid var(--sun);
    background: linear-gradient(135deg, #8a7ad8, #4a3f8a);

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

  }

  &.-rising .face:first-of-type {
    animation: fade-in 2400ms ease-in;
  }

  p {
    color: white;
  }

  .sentence {
    margin: 12px 20px 0 20px;
    font-weight: 800;
  }

  .words {
    margin: 6px 20px 0 20px;
    font-size: 14px;
    opacity: 0.9;
    overflow-wrap: anywhere;
  }

  .join {
    margin-top: 12px;
    padding: 10px 20px;
    border: 0;
    border-radius: 999px;
    font-size: 15px;
    font-weight: 800;
    color: #4a2600;
    background: linear-gradient(180deg, #ffe08a, #ffb23e);
    cursor: pointer;
    transition: transform 150ms $ease;

    &:hover {
      filter: brightness(1.08);
    }

    &:disabled {
      opacity: 0.5;
      transform: none;
    }
  }

  &.-moon .join {
    color: #1a1d4e;
    background: linear-gradient(180deg, #f6f1da, #cfc7f0);
  }
}

@keyframes rise {
  from { transform: translate(-50%, 120px) scale(0.8); filter: brightness(0.6); }
  to { transform: translate(-50%, 0) scale(1); filter: brightness(1); }
}


@keyframes fade-in {
  0%, 60% { opacity: 0; }
  100% { opacity: 1; }
}

</style>
