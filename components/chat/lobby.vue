<script setup>
import { ref, computed, onMounted } from 'vue'
import { useSessionStore } from '@/stores/session'
import { newRoomKey, openRoom, aboutTemplate, cleanName, MAX_NAME } from '@/helpers/chat/room.js'
import { listRooms, forgetRoom } from '@/helpers/chat/rooms.js'
import { sign } from '@/helpers/gm/publisher.js'
import { problemText } from '@/helpers/chat/text.js'
import analytics from '@/helpers/analytics.js'
import { vSquash } from '@/helpers/chat/motion.js'

/*

The way into chat: start a room, or go back to one you've been in.

 */

defineProps({
  badLink: Boolean
})

const emit = defineEmits(['created'])

const sessionStore = useSessionStore()
const loggedIn = computed(() => sessionStore.isLoggedIn && !!sessionStore.publicKey)

const rooms = ref([])
const name = ref('')
const busy = ref(false)
const problem = ref('')

const loginLink = { path: '/login/options', query: { next: '/chat' } }

async function create() {
  if(busy.value) return
  const roomName = cleanName(name.value)
  if(!roomName) return

  busy.value = true
  problem.value = ''
  const room = openRoom(newRoomKey())

  try {
    const about = await sign(aboutTemplate(room, { name: roomName }))
    analytics.track('chat-create')
    emit('created', { code: room.code, about })
  } catch(error) {
    problem.value = problemText(error.message)
  }
  busy.value = false
}

function forget(code) {
  forgetRoom(code)
  rooms.value = listRooms()
}

onMounted(() => {
  rooms.value = listRooms()
})
</script>

<template>
  <div class="chat-lobby">
    <div class="card">
      <h1>Rooms</h1>
      <p class="intro">Small private rooms for you and your friends. Anyone with a room's link can join. Messages are encrypted, so relays can't read them.</p>

      <p v-if="badLink" class="problem">That link doesn't lead to a room. Ask for the link again, all of it.</p>

      <form v-if="loggedIn" class="create" @submit.prevent="create">
        <input
          v-model="name"
          type="text"
          :maxlength="MAX_NAME"
          placeholder="Name a new room"
          aria-label="Room name"
        >
        <button v-squash type="submit" :disabled="busy || !name.trim()">{{ busy ? 'Starting…' : 'Start a room' }}</button>
      </form>
      <NuxtLink v-else v-squash class="login" :to="loginLink">Log in to start a room</NuxtLink>
      <p v-if="problem" class="problem">{{ problem }}</p>

      <template v-if="rooms.length">
        <h2>Your rooms</h2>
        <ul class="rooms">
          <li v-for="room in rooms" :key="room.code">
            <a :href="'/chat#' + room.code">{{ room.name || 'Unnamed room' }}</a>
            <button class="forget" :aria-label="'Forget ' + (room.name || 'this room')" title="Forget this room" @click="forget(room.code)">×</button>
          </li>
        </ul>
        <p class="note">This list only lives in this browser.</p>
      </template>
    </div>
  </div>
</template>

<style scoped lang="scss">

.chat-lobby {
  position: absolute;
  box-sizing: border-box;

  *, *::before, *::after {
    box-sizing: border-box;
  }

  inset: 0;
  overflow-y: auto;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 110px 15px 40px 15px;

  .card {
    width: 100%;
    max-width: 480px;
    padding: 30px;
    border-radius: 28px;
    background: rgba(8, 10, 32, 0.55);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  }

  h1, h2, p {
    color: white;
  }

  h1 {
    margin: 0;
    font-family: 'PoetsenOne';
    font-size: 48px;
    line-height: 1;
  }

  h2 {
    margin: 30px 0 10px 0;
    font-size: 16px;
    opacity: 0.7;
  }

  .intro {
    margin: 12px 0 24px 0;
    line-height: 1.5;
    opacity: 0.85;
  }

  .create {
    display: flex;
    gap: 10px;

    input {
      flex-grow: 1;
      min-width: 0;
      padding: 14px 18px;
      border-radius: 999px;
      border: 0;
      font-size: 16px;
      color: #1a1a2e;
      background: rgba(255, 255, 255, 0.92);
    }
  }

  button[type="submit"], .login {
    padding: 14px 22px;
    border-radius: 999px;
    border: 0;
    white-space: nowrap;
    font-size: 16px;
    font-weight: 800;
    cursor: pointer;
    text-decoration: none;
    color: #4a2600;
    background: linear-gradient(180deg, #ffe08a, #ffb23e);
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

  .login {
    display: inline-block;
  }

  .problem {
    margin: 12px 0 0 0;
    color: #ffc9b0;
  }

  .rooms {
    margin: 0;
    padding: 0;
    list-style: none;

    li {
      display: flex;
      align-items: center;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
    }

    a {
      flex-grow: 1;
      padding: 12px 0;
      font-weight: 700;
      color: white;
      text-decoration: none;

      &:hover {
        color: #ffe08a;
      }
    }

    .forget {
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: 50%;
      font-size: 20px;
      color: white;
      background: transparent;
      opacity: 0.5;
      cursor: pointer;

      &:hover {
        opacity: 1;
        background: rgba(255, 255, 255, 0.12);
      }
    }
  }

  .note {
    margin: 10px 0 0 0;
    font-size: 13px;
    opacity: 0.6;
  }
}

</style>
