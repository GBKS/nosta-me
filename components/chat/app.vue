<script setup>
import { ref, shallowRef, computed, provide, onMounted, onBeforeUnmount } from 'vue'
import { decodeRoomKey } from '@/helpers/chat/room.js'
import { takeReturnRoom } from '@/helpers/chat/rooms.js'
import { createFx } from '@/helpers/chat/motion.js'

/*

/chat shows the list of your rooms, /chat#<room key> shows a room. The room
key only ever lives after the #, so it stays in the browser.

 */

const code = ref('')
const fxLayer = ref(null)

// Bursts and lettering go on one layer over everything, for all of chat.
// Components ask for it with inject('chatFx'); it's ready once mounted.
const fxProxy = {}
provide('chatFx', fxProxy)
const night = ref(false)
// The signed name of a room that was just created, for the room to publish
const created = shallowRef(null)

const isRoom = computed(() => !!decodeRoomKey(code.value))
const badLink = computed(() => !!code.value && !isRoom.value)

function readHash() {
  code.value = window.location.hash.replace(/^#/, '')
}

function onCreated({ code: newCode, about }) {
  created.value = { code: newCode, about }
  window.location.hash = newCode
}

function leave() {
  history.pushState(null, '', '/chat')
  readHash()
}

onMounted(() => {
  Object.assign(fxProxy, createFx(fxLayer.value))
  if(!window.location.hash) {
    const back = takeReturnRoom()
    if(back && decodeRoomKey(back)) history.replaceState(null, '', '/chat#' + back)
  }
  readHash()
  window.addEventListener('hashchange', readHash)
})

onBeforeUnmount(() => window.removeEventListener('hashchange', readHash))
</script>

<template>
  <div class="chat-app" :class="{ '-night': night }">
    <ChatSky @night="night = $event" />
    <ChatRoom
      v-if="isRoom"
      :key="code"
      :code="code"
      :night="night"
      :created="created && created.code == code ? created.about : null"
      @leave="leave"
    />
    <ChatLobby v-else :badLink="badLink" @created="onCreated" />
    <div ref="fxLayer" class="chat-fx" aria-hidden="true" />
  </div>
</template>

<style scoped lang="scss">

.chat-app {
  position: fixed;
  inset: 0;
  color: white;
}

</style>

<style lang="scss">

// Effects are made in JavaScript, outside the scoped styles.
.chat-fx {
  position: fixed;
  inset: 0;
  z-index: 200;
  pointer-events: none;
  overflow: hidden;

  .fx {
    position: absolute;
    left: 0;
    top: 0;
    will-change: transform, opacity;
  }

  .fx-burst svg, .fx-splat svg {
    display: block;
    overflow: visible;
  }

  .fx-line {
    height: 4px;
    border-radius: 2px;
    transform-origin: 0 50%;
    box-shadow: 0 0 0 1.5px rgba(42, 26, 16, 0.6);
  }

  .fx-particle, .fx-carrier {
    line-height: 1;
  }

  .fx-word {
    font-family: 'PoetsenOne';
    line-height: 1;
    white-space: nowrap;
    -webkit-text-stroke: 7px #2a1a10;
    paint-order: stroke fill;
    text-shadow: 3px 4px 0 rgba(42, 26, 16, 0.35);
  }
}

</style>
