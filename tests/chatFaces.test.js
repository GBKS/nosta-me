import { describe, it, expect } from 'vitest'
import { bigEmojiCount, withArms, addToDraft, KAOMOJI, ARMS } from '@/helpers/chat/faces.js'

describe('big emoji', () => {
  it('counts messages that are only a few emoji', () => {
    expect(bigEmojiCount('😂')).toBe(1)
    expect(bigEmojiCount(' 🔥🔥 ')).toBe(2)
    expect(bigEmojiCount('🎉 🥳 🎊')).toBe(3)
  })

  it('treats combined emoji as one', () => {
    expect(bigEmojiCount('👍🏽')).toBe(1)
    expect(bigEmojiCount('👨‍👩‍👧‍👦')).toBe(1)
    expect(bigEmojiCount('🇩🇪')).toBe(1)
    expect(bigEmojiCount('❤️')).toBe(1)
    expect(bigEmojiCount('#️⃣')).toBe(1)
    expect(bigEmojiCount('🏳️‍🌈🏳️‍🌈')).toBe(2)
  })

  it('leaves everything else alone', () => {
    expect(bigEmojiCount('')).toBe(0)
    expect(bigEmojiCount('ok 👍')).toBe(0)
    expect(bigEmojiCount('🔥🔥🔥🔥')).toBe(0)
    expect(bigEmojiCount('1')).toBe(0)
    expect(bigEmojiCount('#')).toBe(0)
    expect(bigEmojiCount('٩(😍)۶')).toBe(0)
    expect(bigEmojiCount('ʕ•ᴥ•ʔ')).toBe(0)
  })
})

describe('kaomoji', () => {
  it('are a short list without repeats', () => {
    expect(new Set(KAOMOJI).size).toBe(KAOMOJI.length)
    expect(new Set(ARMS.map(arms => arms.join(''))).size).toBe(ARMS.length)
  })

  it('go at the end of the draft', () => {
    expect(addToDraft('', 'ʕ•ᴥ•ʔ')).toBe('ʕ•ᴥ•ʔ')
    expect(addToDraft('hi  ', 'ʕ•ᴥ•ʔ')).toBe('hi ʕ•ᴥ•ʔ')
  })

  it('put arms around a lone emoji', () => {
    expect(withArms('😍', ['٩(', ')۶'])).toBe('٩(😍)۶')
    expect(withArms(' 🐸 ', ['ヽ(', ')ﾉ'])).toBe('ヽ(🐸)ﾉ')
  })

  it('bring their own emoji otherwise', () => {
    expect(withArms('', ['٩(', ')۶'])).toBe('٩(😊)۶')
    expect(withArms('yay', ['٩(', ')۶'])).toBe('yay ٩(😊)۶')
  })
})
