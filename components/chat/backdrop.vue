<script setup>
/*

The room's backdrop, drawn over the sky (see helpers/chat/backdrops.js).
'sky' draws nothing, so the sky that follows the time of day shows. The
others are made of gradients and a few shapes, moving slowly; with reduced
motion they hold still.

 */

defineProps({
  name: String
})
</script>

<template>
  <Transition name="backdrop">
    <div v-if="name && name != 'sky'" :key="name" class="chat-backdrop" :class="'-' + name" aria-hidden="true">
      <template v-if="name == 'sunset'">
        <div class="sun" />
        <div class="grid" />
      </template>

      <template v-else-if="name == 'space'">
        <div class="stars" />
        <div class="stars -far" />
        <div class="planet"><div class="ring" /></div>
      </template>

      <template v-else-if="name == 'ocean'">
        <div class="rays" />
        <div class="bubbles"><i v-for="n in 12" :key="n" /></div>
        <div class="sand" />
      </template>

      <template v-else-if="name == 'comic'">
        <div class="burst" />
        <div class="dots" />
      </template>

      <template v-else-if="name == 'candy'">
        <div class="dots" />
        <div class="swirl" />
      </template>

      <template v-else-if="name == 'lava'">
        <div class="blobs"><i v-for="n in 5" :key="n" /></div>
      </template>

      <template v-else-if="name == 'disco'">
        <div class="beams"><i v-for="n in 3" :key="n" /></div>
        <div class="ball">🪩</div>
        <div class="floor" />
      </template>
    </div>
  </Transition>
</template>

<style scoped lang="scss">

.chat-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;

  > div, .blobs i, .beams i, .bubbles i {
    position: absolute;
  }
}

// Retro sunset: a striped sun sinking behind a glowing grid
.-sunset {
  background: linear-gradient(180deg, #1b0a3c 0%, #4a1466 30%, #b0306e 55%, #ff7b5c 68%, #ffc36b 72%, #2a0b3d 72.2%, #1b0a3c 100%);

  .sun {
    left: 50%;
    top: 72%;
    width: min(56vw, 380px);
    aspect-ratio: 1;
    border-radius: 50%;
    translate: -50% -78%;
    background: linear-gradient(180deg, #ffe66b 0%, #ff9f5a 50%, #ff4f8b 100%);
    box-shadow: 0 0 60px rgba(255, 120, 120, 0.6);
    // Slices through the bottom half
    mask-image: linear-gradient(180deg, black 50%, transparent 50%, transparent 54%, black 54%, black 60%, transparent 60%, transparent 65%, black 65%, black 70%, transparent 70%, transparent 76%, black 76%, black 81%, transparent 81%, transparent 88%, black 88%);
  }

  .grid {
    left: -50%;
    right: -50%;
    top: 72%;
    bottom: -20%;
    background:
      linear-gradient(90deg, rgba(255, 79, 216, 0.8) 2px, transparent 2px) 0 0 / 60px 60px,
      linear-gradient(0deg, rgba(255, 79, 216, 0.8) 2px, transparent 2px) 0 0 / 60px 60px;
    transform: perspective(300px) rotateX(62deg);
    transform-origin: 50% 0;
    animation: grid-run 1.6s linear infinite;
    mask-image: linear-gradient(180deg, transparent, black 30%);
  }
}

@keyframes grid-run {
  to { background-position: 0 60px, 0 60px; }
}

// Deep space: nebulas, two layers of stars and a ringed planet
.-space {
  background:
    radial-gradient(ellipse 60% 40% at 20% 30%, rgba(150, 60, 255, 0.35), transparent),
    radial-gradient(ellipse 50% 50% at 85% 70%, rgba(0, 180, 255, 0.25), transparent),
    radial-gradient(ellipse 40% 30% at 60% 15%, rgba(255, 80, 180, 0.2), transparent),
    #05040f;

  .stars {
    inset: 0;
    background-image:
      radial-gradient(1.5px 1.5px at 10% 20%, white, transparent),
      radial-gradient(1px 1px at 25% 65%, white, transparent),
      radial-gradient(2px 2px at 40% 35%, white, transparent),
      radial-gradient(1px 1px at 55% 80%, white, transparent),
      radial-gradient(1.5px 1.5px at 70% 25%, white, transparent),
      radial-gradient(1px 1px at 85% 55%, white, transparent),
      radial-gradient(2px 2px at 92% 12%, white, transparent),
      radial-gradient(1px 1px at 5% 90%, white, transparent);
    background-size: 340px 340px;
    animation: twinkle 4s ease-in-out infinite alternate;

    &.-far {
      background-size: 190px 190px;
      opacity: 0.5;
      animation-delay: -2s;
    }
  }

  .planet {
    right: 12%;
    top: 22%;
    width: min(26vw, 150px);
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, #ffc6a0, #e2667d 55%, #5b2a7a 100%);
    box-shadow: inset -12px -10px 30px rgba(20, 0, 40, 0.5), 0 0 40px rgba(255, 120, 150, 0.25);
    animation: float 9s ease-in-out infinite;

    .ring {
      position: absolute;
      inset: 38% -32%;
      border-radius: 50%;
      border: 5px solid rgba(255, 230, 200, 0.7);
      border-top-color: transparent;
      rotate: -16deg;
    }
  }
}

@keyframes twinkle {
  from { opacity: 1; }
  to { opacity: 0.45; }
}

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-14px); }
}

// Underwater: light from above, bubbles rising, sand at the bottom
.-ocean {
  background: linear-gradient(180deg, #2ab3d6 0%, #0b6fa0 40%, #063f6b 80%, #04294a 100%);

  .rays {
    inset: -20% -10% 30% -10%;
    background: repeating-linear-gradient(100deg, transparent 0 60px, rgba(255, 255, 255, 0.09) 60px 110px, transparent 110px 190px);
    mask-image: linear-gradient(180deg, black, transparent);
    animation: sway 8s ease-in-out infinite alternate;
  }

  .bubbles i {
    bottom: -30px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.55);
    background: radial-gradient(circle at 30% 30%, rgba(255, 255, 255, 0.6), transparent 40%);
    animation: rise 9s linear infinite;

    @for $i from 1 through 12 {
      &:nth-child(#{$i}) {
        left: #{($i * 37) % 100}%;
        width: #{8 + ($i * 7) % 16}px;
        height: #{8 + ($i * 7) % 16}px;
        animation-duration: #{7 + ($i * 3) % 7}s;
        animation-delay: #{-($i * 1.3)}s;
      }
    }
  }

  .sand {
    left: -5%;
    right: -5%;
    bottom: -40px;
    height: 120px;
    border-radius: 50% 50% 0 0;
    background: radial-gradient(rgba(120, 90, 40, 0.25) 1.5px, transparent 2px) 0 0 / 14px 14px, #d8b878;
    opacity: 0.85;
  }
}

@keyframes sway {
  from { transform: translateX(-30px) skewX(-4deg); }
  to { transform: translateX(30px) skewX(4deg); }
}

@keyframes rise {
  from { transform: translate(0, 0); opacity: 0; }
  10% { opacity: 1; }
  50% { transform: translate(12px, -55vh); }
  to { transform: translate(-6px, -110vh); opacity: 0.6; }
}

// Comic: an impact burst of speed lines with halftone dots, turning slowly
.-comic {
  background: #ffb02e;

  .burst {
    left: 50%;
    top: 45%;
    width: 220vmax;
    height: 220vmax;
    translate: -50% -50%;
    background: repeating-conic-gradient(from 0deg, #ffd23f 0deg 7deg, #ff9a1f 7deg 15deg);
    animation: spin 60s linear infinite;
  }

  .dots {
    inset: 0;
    background: radial-gradient(circle, rgba(170, 40, 20, 0.28) 2.2px, transparent 2.6px) 0 0 / 14px 14px;
    mask-image: radial-gradient(circle at 50% 45%, transparent 15%, black 75%);
  }
}

@keyframes spin {
  to { rotate: 360deg; }
}

// Candy: polka dots drifting over a candy swirl
.-candy {
  background: linear-gradient(160deg, #ff7ac0, #c77dff 60%, #7ad8ff);

  .swirl {
    left: 50%;
    top: 50%;
    width: 200vmax;
    height: 200vmax;
    translate: -50% -50%;
    background: repeating-conic-gradient(rgba(255, 255, 255, 0.12) 0deg 15deg, transparent 15deg 30deg);
    animation: spin 90s linear infinite reverse;
  }

  .dots {
    inset: -60px;
    z-index: 1;
    background:
      radial-gradient(circle, rgba(255, 255, 255, 0.45) 9px, transparent 10px) 0 0 / 60px 60px,
      radial-gradient(circle, rgba(255, 255, 255, 0.3) 5px, transparent 6px) 30px 30px / 60px 60px;
    animation: drift 6s linear infinite;
  }
}

@keyframes drift {
  to { transform: translate(60px, 60px); }
}

// Lava lamp: big soft blobs rising and sinking
.-lava {
  background: linear-gradient(180deg, #2b0f3a, #5a1640 60%, #8a2a2a);

  .blobs {
    inset: 0;
    filter: blur(28px);

    i {
      border-radius: 50%;
      background: radial-gradient(circle at 40% 35%, #ffcf5c, #ff5a3d 60%, #e0246a);
      animation: lava 18s ease-in-out infinite alternate;

      &:nth-child(1) { left: 8%; bottom: 0; width: 38vmin; height: 42vmin; }
      &:nth-child(2) { left: 55%; bottom: 10%; width: 30vmin; height: 30vmin; animation-duration: 23s; animation-delay: -6s; }
      &:nth-child(3) { left: 30%; bottom: 40%; width: 22vmin; height: 26vmin; animation-duration: 15s; animation-delay: -3s; }
      &:nth-child(4) { left: 72%; bottom: 55%; width: 26vmin; height: 22vmin; animation-duration: 27s; animation-delay: -12s; }
      &:nth-child(5) { left: 15%; bottom: 70%; width: 18vmin; height: 20vmin; animation-duration: 20s; animation-delay: -9s; }
    }
  }
}

@keyframes lava {
  0% { transform: translate(0, 0) scale(1, 1); }
  33% { transform: translate(4vw, -30vh) scale(0.85, 1.15); }
  66% { transform: translate(-3vw, -12vh) scale(1.15, 0.9); }
  100% { transform: translate(2vw, -45vh) scale(0.95, 1.05); }
}

// Disco: sweeping coloured beams from a mirror ball, a glowing floor
.-disco {
  background: radial-gradient(ellipse at 50% 0%, #3a1a6a, #120a24 70%);

  .beams i {
    left: 50%;
    top: 40px;
    width: 140vmax;
    height: 140vmax;
    translate: -50% -50%;
    mix-blend-mode: screen;
    animation: sweep 7s ease-in-out infinite alternate;

    &:nth-child(1) { background: conic-gradient(from 160deg, transparent 0deg, rgba(255, 60, 200, 0.45) 8deg, transparent 16deg); }
    &:nth-child(2) { background: conic-gradient(from 180deg, transparent 0deg, rgba(60, 200, 255, 0.45) 8deg, transparent 16deg); animation-duration: 5s; animation-direction: alternate-reverse; }
    &:nth-child(3) { background: conic-gradient(from 195deg, transparent 0deg, rgba(255, 230, 80, 0.4) 8deg, transparent 16deg); animation-duration: 9s; }
  }

  .ball {
    left: 50%;
    top: 4px;
    translate: -50% 0;
    font-size: 54px;
    line-height: 1;
    filter: drop-shadow(0 0 18px rgba(255, 255, 255, 0.6));
    animation: spin-ball 4s linear infinite;
  }

  .floor {
    left: -50%;
    right: -50%;
    bottom: -10%;
    height: 38%;
    background: conic-gradient(rgba(255, 60, 200, 0.35) 25%, rgba(60, 200, 255, 0.35) 0 50%, rgba(255, 230, 80, 0.3) 0 75%, rgba(120, 255, 160, 0.3) 0) 0 0 / 120px 120px;
    transform: perspective(300px) rotateX(60deg);
    transform-origin: 50% 100%;
    mask-image: linear-gradient(180deg, transparent, black 60%);
    animation: floor-glow 1s steps(2) infinite;
  }
}

@keyframes sweep {
  from { rotate: -35deg; }
  to { rotate: 35deg; }
}

@keyframes spin-ball {
  0%, 100% { transform: rotate(-8deg); }
  50% { transform: rotate(8deg); }
}

@keyframes floor-glow {
  to { background-position: 120px 0; }
}

.backdrop-enter-active, .backdrop-leave-active {
  transition: opacity 700ms ease;
}

.backdrop-enter-from, .backdrop-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .chat-backdrop, .chat-backdrop * {
    animation: none !important;
  }
}

</style>
