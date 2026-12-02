<script setup>
import { ref, computed, watch, inject, onBeforeUnmount } from 'vue'
import { lineOf, untilHatched } from '@/helpers/chat/pet.js'
import { centerOf, wobble, reducedMotion } from '@/helpers/chat/motion.js'
import * as sounds from '@/helpers/gm/sounds.js'

/*

The room's pet, sitting in the corner (see helpers/chat/pet.js). It eats
what's said (`feed`), cheers at reactions (`cheer`), hatches and grows while
you watch, and says something when you poke it.

 */

const props = defineProps({
  pet: Object, // from petOf
  stage: String,
  mood: String,
  food: Number,
  loaded: Boolean
})

const fx = inject('chatFx', null)
const root = ref(null)
const line = ref('')
const action = ref('') // 'eat', 'cheer' or 'poke', for a moment
let lineTimer = null
let actionTimer = null

const SIZES = { baby: 0.68, kid: 0.84, grown: 1 }

// Where the head is, by shape, so the face and extras sit right
const HEADS = {
  blob: { top: 31, eyes: 58, body: 'M14 78 Q12 34 50 30 Q88 34 86 78 Q86 90 50 90 Q14 90 14 78Z' },
  round: { top: 26, eyes: 54, body: 'M50 26 A32 32 0 1 1 49.9 26Z' },
  tall: { top: 20, eyes: 48, body: 'M30 90 Q20 90 22 60 Q24 20 50 20 Q76 20 78 60 Q80 90 70 90Z' }
}

const head = computed(() => HEADS[props.pet.shape] || HEADS.blob)
const colors = computed(() => {
  const hue = props.pet.hue
  return {
    body: `hsl(${hue} 70% 66%)`,
    dark: `hsl(${hue} 45% 42%)`,
    belly: `hsl(${hue} 85% 86%)`,
    shell: `hsl(${hue} 60% 93%)`,
    pop: `hsl(${(hue + 180) % 360} 80% 68%)`
  }
})

const scale = computed(() => SIZES[props.stage] || 1)
const hasExtra = computed(() => props.stage == 'kid' || props.stage == 'grown')
const label = computed(() => {
  if(props.stage == 'egg') return `${props.pet.name}'s egg. Poke it`
  return `${props.pet.name}, the room's pet (${props.stage}, ${props.mood}). Poke it`
})

function act(name, ms = 700) {
  action.value = ''
  clearTimeout(actionTimer)
  // Next frame, so the same action can play again
  requestAnimationFrame(() => {
    action.value = name
    actionTimer = setTimeout(() => { action.value = '' }, ms)
  })
}

function say(text, ms = 3200) {
  line.value = text
  clearTimeout(lineTimer)
  lineTimer = setTimeout(() => { line.value = '' }, ms)
}

function spot() {
  return root.value ? centerOf(root.value) : null
}

// Something was said in the room
function feed() {
  act('eat', 600)
  const at = spot()
  // Not while it's saying something, or asleep
  if(!fx || !at || line.value || props.stage == 'egg' || props.mood == 'sleepy') return
  fx.lettering({ x: at.x, y: at.y - 36, text: 'nom!', size: 18, tilt: 8, color: '#ffe08a', rise: 24 })
}

// Someone reacted to something
function cheer() {
  act('cheer', 700)
  const at = spot()
  if(fx && at && props.stage != 'egg') fx.particles({ ...at, items: ['💖', '✨'], count: 4, size: 16, speed: 220 })
}

function poke() {
  act('poke', 650)
  sounds.chime(2, 0.03)
  say(lineOf({ name: props.pet.name, stage: props.stage, mood: props.mood, food: props.food }))
  const at = spot()
  if(fx && at && props.stage != 'egg') fx.particles({ ...at, items: ['💕'], count: 3, size: 16, speed: 200 })
}

// Hatching and growing up, if it happens while you're here
watch(() => props.stage, (stage, before) => {
  if(!props.loaded || !before || stage == before) return
  const at = spot()
  if(before == 'egg') {
    say(`Hi! I’m ${props.pet.name}!`, 4500)
    sounds.chime(3, 0.06)
    if(fx && at) {
      fx.burst({ ...at, size: 140, color: colors.value.belly })
      fx.particles({ ...at, items: ['🥚', '✨', '🐣'], count: 10, size: 22, speed: 380, spread: Math.PI * 2 })
      fx.lettering({ x: at.x, y: at.y - 60, text: 'HATCHED!', size: 36, tilt: -6, color: '#ffe08a' })
    }
  } else if(fx && at) {
    say(stage == 'grown' ? 'All grown up!' : 'I grew!', 3500)
    fx.particles({ ...at, items: ['⭐', '✨'], count: 8, size: 20, speed: 320, spread: Math.PI * 2 })
    fx.lettering({ x: at.x, y: at.y - 60, text: `${props.pet.name} grew!`, size: 28, tilt: 6, color: '#7dffa8' })
  }
  if(root.value && !reducedMotion()) wobble(root.value)
})

defineExpose({ feed, cheer })

onBeforeUnmount(() => {
  clearTimeout(lineTimer)
  clearTimeout(actionTimer)
})
</script>

<template>
  <div class="chat-pet" :class="['-' + stage, '-' + mood, action ? '-' + action : '']">
    <Transition name="line">
      <div v-if="line" class="line" role="status">{{ line }}</div>
    </Transition>
    <button ref="root" class="creature" :aria-label="label" :title="stage == 'egg' ? `${pet.name}'s egg: ${untilHatched(food)} more to hatch` : pet.name" @click="poke">
      <svg viewBox="0 0 100 100" width="72" height="72" aria-hidden="true">
        <!-- An egg until enough has been said -->
        <g v-if="stage == 'egg'" class="egg">
          <path d="M50 18 C72 18 82 52 82 66 C82 82 68 92 50 92 C32 92 18 82 18 66 C18 52 28 18 50 18Z" :fill="colors.shell" stroke="#2a1a10" stroke-width="3" />
          <circle cx="38" cy="46" r="6" :fill="colors.body" />
          <circle cx="63" cy="60" r="8" :fill="colors.body" />
          <circle cx="44" cy="76" r="5" :fill="colors.body" />
          <path v-if="food >= 1" d="M24 60 L33 54 L40 62 L49 53 L56 61 L63 55" fill="none" stroke="#2a1a10" stroke-width="2.5" stroke-linejoin="round" />
          <path v-if="food >= 2" d="M56 30 L60 37 L67 33 L71 40" fill="none" stroke="#2a1a10" stroke-width="2.5" stroke-linejoin="round" />
        </g>

        <g v-else :transform="`translate(50 92) scale(${scale}) translate(-50 -92)`"><g class="body">
          <!-- Behind the body -->
          <g v-if="hasExtra && pet.extra == 'ears'">
            <path :d="`M28 ${head.top + 10} L22 ${head.top - 14} L44 ${head.top + 2}Z`" :fill="colors.body" stroke="#2a1a10" stroke-width="3" stroke-linejoin="round" />
            <path :d="`M72 ${head.top + 10} L78 ${head.top - 14} L56 ${head.top + 2}Z`" :fill="colors.body" stroke="#2a1a10" stroke-width="3" stroke-linejoin="round" />
          </g>
          <g v-if="hasExtra && pet.extra == 'horns'" fill="#fff3d6" stroke="#2a1a10" stroke-width="2.5" stroke-linejoin="round">
            <path :d="`M33 ${head.top + 6} Q26 ${head.top - 6} 32 ${head.top - 16} Q37 ${head.top - 4} 43 ${head.top + 3}Z`" />
            <path :d="`M67 ${head.top + 6} Q74 ${head.top - 6} 68 ${head.top - 16} Q63 ${head.top - 4} 57 ${head.top + 3}Z`" />
          </g>
          <g v-if="hasExtra && pet.extra == 'antenna'">
            <path :d="`M50 ${head.top + 2} Q46 ${head.top - 8} 52 ${head.top - 16}`" fill="none" stroke="#2a1a10" stroke-width="3" />
            <circle class="bulb" cx="52" :cy="head.top - 18" r="5" :fill="colors.pop" stroke="#2a1a10" stroke-width="2.5" />
          </g>
          <g v-if="hasExtra && pet.extra == 'sprout'">
            <path :d="`M50 ${head.top + 2} L50 ${head.top - 12}`" stroke="#2a1a10" stroke-width="3" />
            <ellipse cx="43" :cy="head.top - 14" rx="8" ry="4" fill="#7ddc6a" stroke="#2a1a10" stroke-width="2.5" :transform="`rotate(-25 43 ${head.top - 14})`" />
            <ellipse cx="57" :cy="head.top - 16" rx="8" ry="4" fill="#7ddc6a" stroke="#2a1a10" stroke-width="2.5" :transform="`rotate(25 57 ${head.top - 16})`" />
          </g>

          <ellipse cx="37" cy="90" rx="8" ry="4.5" :fill="colors.dark" stroke="#2a1a10" stroke-width="2.5" />
          <ellipse cx="63" cy="90" rx="8" ry="4.5" :fill="colors.dark" stroke="#2a1a10" stroke-width="2.5" />

          <path :d="head.body" :fill="colors.body" stroke="#2a1a10" stroke-width="3" stroke-linejoin="round" />
          <ellipse cx="50" :cy="head.eyes + 22" rx="17" ry="10" :fill="colors.belly" />
          <g v-if="pet.spots" :fill="colors.dark" opacity="0.3">
            <circle cx="25" :cy="head.eyes + 8" r="4.5" />
            <circle cx="76" :cy="head.eyes + 14" r="3.5" />
            <circle cx="64" :cy="head.top + 9" r="3" />
          </g>

          <!-- The face -->
          <g class="face">
            <template v-if="mood == 'party'">
              <path :d="`M34 ${head.eyes + 2} L40 ${head.eyes - 4} L46 ${head.eyes + 2}`" fill="none" stroke="#2a1a10" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
              <path :d="`M54 ${head.eyes + 2} L60 ${head.eyes - 4} L66 ${head.eyes + 2}`" fill="none" stroke="#2a1a10" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
              <path :d="`M43 ${head.eyes + 8} Q50 ${head.eyes + 21} 57 ${head.eyes + 8}Z`" fill="#7a2a3a" stroke="#2a1a10" stroke-width="2.5" stroke-linejoin="round" />
            </template>
            <template v-else-if="mood == 'sleepy'">
              <path :d="`M35 ${head.eyes} Q40 ${head.eyes + 4} 45 ${head.eyes}`" fill="none" stroke="#2a1a10" stroke-width="3" stroke-linecap="round" />
              <path :d="`M55 ${head.eyes} Q60 ${head.eyes + 4} 65 ${head.eyes}`" fill="none" stroke="#2a1a10" stroke-width="3" stroke-linecap="round" />
              <circle cx="50" :cy="head.eyes + 11" r="2.5" fill="#2a1a10" />
            </template>
            <template v-else>
              <g class="eyes">
                <circle cx="40" :cy="head.eyes" :r="mood == 'sulky' ? 4 : 5" fill="#2a1a10" />
                <circle cx="60" :cy="head.eyes" :r="mood == 'sulky' ? 4 : 5" fill="#2a1a10" />
                <circle cx="41.6" :cy="head.eyes - 1.6" r="1.6" fill="white" />
                <circle cx="61.6" :cy="head.eyes - 1.6" r="1.6" fill="white" />
              </g>
              <template v-if="mood == 'sulky'">
                <path :d="`M33 ${head.eyes - 5} L44 ${head.eyes - 9}`" stroke="#2a1a10" stroke-width="2.5" stroke-linecap="round" />
                <path :d="`M67 ${head.eyes - 5} L56 ${head.eyes - 9}`" stroke="#2a1a10" stroke-width="2.5" stroke-linecap="round" />
                <path :d="`M45 ${head.eyes + 13} Q50 ${head.eyes + 8} 55 ${head.eyes + 13}`" fill="none" stroke="#2a1a10" stroke-width="2.5" stroke-linecap="round" />
              </template>
              <path v-else-if="mood == 'happy'" :d="`M44 ${head.eyes + 9} Q50 ${head.eyes + 15} 56 ${head.eyes + 9}`" fill="none" stroke="#2a1a10" stroke-width="2.5" stroke-linecap="round" />
              <path v-else :d="`M46 ${head.eyes + 10} Q50 ${head.eyes + 13} 54 ${head.eyes + 10}`" fill="none" stroke="#2a1a10" stroke-width="2.5" stroke-linecap="round" />
            </template>
            <g v-if="mood != 'sulky'" fill="#ff8fb0" opacity="0.55">
              <ellipse cx="31" :cy="head.eyes + 7" rx="5" ry="3" />
              <ellipse cx="69" :cy="head.eyes + 7" rx="5" ry="3" />
            </g>
          </g>

          <!-- On top -->
          <g v-if="hasExtra && pet.extra == 'bow'" stroke="#2a1a10" stroke-width="2.5" stroke-linejoin="round">
            <path :d="`M62 ${head.top + 6} L51 ${head.top - 2} L52 ${head.top + 14}Z`" fill="#ff5ad8" />
            <path :d="`M62 ${head.top + 6} L73 ${head.top - 2} L72 ${head.top + 14}Z`" fill="#ff5ad8" />
            <circle cx="62" :cy="head.top + 6" r="3.5" fill="#ff9ae8" />
          </g>
        </g></g>
      </svg>

      <span v-if="stage != 'egg' && mood == 'sleepy'" class="zzz" aria-hidden="true"><i>z</i><i>z</i><i>z</i></span>
      <span v-if="stage != 'egg' && mood == 'sulky'" class="cloud" aria-hidden="true">🌧️</span>
      <span v-if="stage != 'egg' && mood == 'party'" class="notes" aria-hidden="true"><i>♪</i><i>♫</i></span>
      <span v-if="stage == 'grown' && mood != 'sulky'" class="sparkle" aria-hidden="true">✨</span>
    </button>
  </div>
</template>

<style scoped lang="scss">

$spring: cubic-bezier(0.3, 1.6, 0.5, 1);

.chat-pet {
  position: relative;
  width: 72px;
  height: 72px;

  .creature {
    position: relative;
    display: block;
    width: 72px;
    height: 72px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    filter: drop-shadow(0 6px 8px rgba(0, 0, 0, 0.25));
    -webkit-tap-highlight-color: transparent;

    svg {
      display: block;
      overflow: visible;
    }
  }

  .body, .egg {
    transform-box: view-box;
    transform-origin: 50% 92%;
  }

  // Idle: breathing; a blink now and then
  .body {
    animation: breathe 2.6s ease-in-out infinite;
  }

  .eyes {
    transform-box: fill-box;
    transform-origin: 50% 50%;
    animation: blink 5s infinite;
  }

  .egg {
    animation: rock 3s ease-in-out infinite;
  }

  &.-sleepy .body {
    animation-duration: 4.5s;
  }

  &.-sulky .body {
    animation: none;
    translate: 0 3px;
  }

  &.-party .body {
    animation: bounce 0.5s ease-in-out infinite alternate;
  }

  &.-eat .creature, &.-cheer .creature, &.-poke .creature {
    animation: hop 0.55s $spring;
  }

  &.-poke .egg {
    animation: rattle 0.5s linear;
  }

  .line {
    position: absolute;
    right: 0;
    bottom: calc(100% + 10px);
    width: max-content;
    max-width: 200px;
    padding: 8px 12px;
    border-radius: 16px 16px 4px 16px;
    color: #1a1a2e;
    background: white;
    font-size: 13px;
    font-weight: 700;
    line-height: 1.3;
    text-align: left;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
    pointer-events: none;
  }

  .zzz, .notes {
    position: absolute;
    right: -2px;
    top: -6px;
    pointer-events: none;

    i {
      position: absolute;
      font-style: normal;
      font-weight: 800;
      color: white;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
      opacity: 0;
      animation: drift 3s linear infinite;
    }

    i:nth-child(2) {
      animation-delay: 1s;
    }

    i:nth-child(3) {
      animation-delay: 2s;
    }
  }

  .zzz i {
    font-size: 14px;
  }

  .notes i {
    font-size: 16px;
    color: #ffe08a;
    animation-duration: 1.4s;

    &:nth-child(2) {
      animation-delay: 0.7s;
    }
  }

  .cloud {
    position: absolute;
    left: 50%;
    top: -18px;
    font-size: 22px;
    translate: -50% 0;
    animation: hover 3s ease-in-out infinite;
    pointer-events: none;
  }

  .sparkle {
    position: absolute;
    left: 2px;
    top: 4px;
    font-size: 14px;
    animation: twinkle 2.4s ease-in-out infinite;
    pointer-events: none;
  }
}

@keyframes breathe {
  0%, 100% { transform: scale(1, 1); }
  50% { transform: scale(1.04, 0.96); }
}

@keyframes blink {
  0%, 94%, 100% { transform: scaleY(1); }
  97% { transform: scaleY(0.1); }
}

@keyframes rock {
  0%, 70%, 100% { transform: rotate(0deg); }
  76% { transform: rotate(-7deg); }
  82% { transform: rotate(6deg); }
  88% { transform: rotate(-4deg); }
  94% { transform: rotate(2deg); }
}

@keyframes rattle {
  0%, 100% { transform: rotate(0deg); }
  20% { transform: rotate(-12deg); }
  40% { transform: rotate(10deg); }
  60% { transform: rotate(-8deg); }
  80% { transform: rotate(5deg); }
}

@keyframes bounce {
  from { transform: translateY(0) rotate(-6deg) scale(1.02, 0.98); }
  to { transform: translateY(-9px) rotate(6deg) scale(0.98, 1.03); }
}

@keyframes hop {
  0% { transform: translateY(0) scale(1, 1); }
  25% { transform: translateY(2px) scale(1.15, 0.85); }
  55% { transform: translateY(-16px) scale(0.92, 1.1); }
  100% { transform: translateY(0) scale(1, 1); }
}

@keyframes drift {
  0% { opacity: 0; transform: translate(0, 0) scale(0.7); }
  20% { opacity: 1; }
  100% { opacity: 0; transform: translate(12px, -26px) scale(1.2); }
}

@keyframes hover {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3px); }
}

@keyframes twinkle {
  0%, 100% { opacity: 0.2; transform: scale(0.7); }
  50% { opacity: 1; transform: scale(1.1); }
}

.line-enter-active {
  transition: opacity 150ms, transform 300ms $spring;
}

.line-leave-active {
  transition: opacity 200ms;
}

.line-enter-from {
  opacity: 0;
  transform: translateY(8px) scale(0.8);
}

.line-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .chat-pet {
    .body, .egg, .eyes, .creature, .zzz i, .notes i, .cloud, .sparkle {
      animation: none !important;
    }

    .zzz i:first-child, .notes i:first-child {
      opacity: 1;
    }
  }
}

</style>
