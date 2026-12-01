<script setup>
useHead({
  title: 'Chat · Nosta',
  meta: [
    { name: 'description', content: 'Small private chat rooms on Nostr, shared by link.' }
  ]
})
</script>

<template>
  <div class="chat-page">
    <ClientOnly>
      <ChatApp />
      <template #fallback>
        <div class="chat-loading">chat</div>
      </template>
    </ClientOnly>
  </div>
</template>

<style scoped lang="scss">

.chat-loading {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  background-color: #070a1f;
  color: rgba(255, 255, 255, 0.5);
  font-family: 'PoetsenOne';
  font-size: 48px;
}

</style>
