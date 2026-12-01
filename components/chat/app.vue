<script setup>
import { ref, shallowRef, computed, onMounted, onBeforeUnmount } from 'vue'
import { decodeRoomKey } from '@/helpers/chat/room.js'
import { takeReturnRoom } from '@/helpers/chat/rooms.js'

/*

/chat shows the list of your rooms, /chat#<room key> shows a room. The room
key only ever lives after the #, so it stays in the browser.

 */

const code = ref('')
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
  </div>
</template>

<style scoped lang="scss">

.chat-app {
  position: fixed;
  inset: 0;
  color: white;
}

</style>
