<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { paletteAt, isNight, SUNRISE, SUNSET } from '@/helpers/gm/scene.js'

/*

The sky behind a chat room. It follows the time of day where you are, with
the colours of the gm sky, and a sun or moon crossing it. Only colours and a
transform change, once a minute.

 */

const emit = defineEmits(['night'])

const root = ref(null)
let timer = null

function hourNow() {
  const date = new Date()
  return date.getHours() + date.getMinutes() / 60
}

function update() {
  const element = root.value
  if(!element) return

  const hour = hourNow()
  const colors = paletteAt(hour)
  for(const name of ['top', 'mid', 'low', 'glow', 'sun', 'front']) element.style.setProperty('--' + name, colors[name])
  element.style.setProperty('--glowOp', colors.glowOp)
  element.style.setProperty('--stars', colors.stars)

  // How far the sun (or the moon, at night) is along its arc, 0 to 1
  const night = isNight(hour)
  const progress = night
    ? ((((hour - SUNSET) % 24) + 24) % 24) / (24 - (SUNSET - SUNRISE))
    : Math.min(1, Math.max(0, (hour - SUNRISE) / (SUNSET - SUNRISE)))
  const x = 8 + progress * 84
  const y = 70 - Math.sin(Math.PI * progress) * 58
  element.style.setProperty('--orbX', x.toFixed(1) + 'vw')
  element.style.setProperty('--orbY', y.toFixed(1) + 'vh')
  element.classList.toggle('-night', night)
  emit('night', night)
}

onMounted(() => {
  update()
  timer = setInterval(update, 60000)
})

onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <div ref="root" class="chat-sky" aria-hidden="true">
    <div class="stars" />
    <div class="glow" />
    <div class="orb" />
    <div class="ground" />
  </div>
</template>

<style scoped lang="scss">

.chat-sky {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: linear-gradient(180deg, var(--top, #070a1f) 0%, var(--mid, #121741) 55%, var(--low, #262a5c) 100%);
  transition: background 2s linear;

  > div {
    position: absolute;
  }

  .stars {
    inset: 0 0 30% 0;
    opacity: var(--stars, 0);
    background-image:
      radial-gradient(1.5px 1.5px at 12% 18%, white, transparent),
      radial-gradient(1px 1px at 27% 42%, white, transparent),
      radial-gradient(1.5px 1.5px at 44% 12%, white, transparent),
      radial-gradient(1px 1px at 63% 30%, white, transparent),
      radial-gradient(1.5px 1.5px at 78% 8%, white, transparent),
      radial-gradient(1px 1px at 88% 38%, white, transparent),
      radial-gradient(1px 1px at 6% 52%, white, transparent),
      radial-gradient(1.5px 1.5px at 35% 60%, white, transparent),
      radial-gradient(1px 1px at 92% 58%, white, transparent);
    background-size: 600px 500px;
  }

  .glow {
    left: -10%;
    right: -10%;
    bottom: 0;
    height: 55%;
    opacity: var(--glowOp, 0.2);
    background: radial-gradient(ellipse at 50% 100%, var(--glow, #4a3f8a), transparent 70%);
  }

  .orb {
    left: 0;
    top: 0;
    width: 90px;
    height: 90px;
    margin: -45px 0 0 -45px;
    border-radius: 50%;
    transform: translate(var(--orbX, 50vw), var(--orbY, 30vh));
    background: radial-gradient(circle, var(--sun, #fff1c4) 0 40%, transparent 41%);
    box-shadow: 0 0 80px 20px color-mix(in srgb, var(--sun, #fff1c4) 35%, transparent);
    transition: transform 60s linear;
  }

  &.-night .orb {
    width: 56px;
    height: 56px;
    margin: -28px 0 0 -28px;
    background: radial-gradient(circle at 38% 38%, #fbf7e6, #d9d2b4);
    box-shadow: 0 0 40px 6px rgba(244, 239, 216, 0.25);
  }

  .ground {
    left: 0;
    right: 0;
    bottom: 0;
    height: 14vh;
    background: var(--front, #06071a);
    border-radius: 50% 50% 0 0 / 30% 30% 0 0;
    transform: scaleX(1.3);
  }
}

</style>
