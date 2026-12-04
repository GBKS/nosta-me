/*

Faces for chat: messages that are only emoji show big, and a tray of
kaomoji to drop into what you're writing. Arms go around emoji: ٩(😍)۶.

Both are plain text, so they read fine in any other app too.

 */

// At most this many emoji show big; more than that is a normal message.
export const MAX_BIG = 3

const segmenter = typeof Intl != 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

// One emoji, including skin tones, ZWJ families, flags and keycaps.
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]️?⃣)/u

export function graphemes(text) {
  if(segmenter) return Array.from(segmenter.segment(text), part => part.segment)
  return Array.from(text)
}

// How many emoji a message is made of, if it's nothing but 1 to MAX_BIG
// emoji (spaces between are fine). 0 for anything else.
export function bigEmojiCount(text) {
  const parts = graphemes(String(text || '').trim()).filter(part => part.trim())
  if(!parts.length || parts.length > MAX_BIG) return 0
  return parts.every(part => EMOJI.test(part)) ? parts.length : 0
}

// Words and the spaces between them, each word split into letters, for
// text whose letters move one by one: [{ space: ' ' }, { letters: [...],
// start }], where start counts the letters before this word.
export function wordsOf(text) {
  let count = 0
  return String(text || '').split(/(\s+)/).filter(Boolean).map(part => {
    if(!part.trim()) return { space: part }
    const letters = graphemes(part)
    const word = { letters, start: count }
    count += letters.length
    return word
  })
}

export const KAOMOJI = [
  '(◕‿◕)',
  '(＾▽＾)',
  '(´｡• ᵕ •｡`)',
  '(ノ◕ヮ◕)ノ*:･ﾟ✧',
  '(╯°□°)╯︵ ┻━┻',
  '┬─┬ノ( º _ ºノ)',
  '¯\\_(ツ)_/¯',
  '(ಠ_ಠ)',
  '(｡•́︿•̀｡)',
  '(╥﹏╥)',
  '(•̀ᴗ•́)و ̑̑',
  '( ˘ ³˘)♥',
  'ʕ•ᴥ•ʔ',
  '(=^･ω･^=)',
  '(っ˘ڡ˘ς)',
  '(¬‿¬)',
  '( •_•)>⌐■-■',
  '(∩^o^)⊃━☆'
]

// Arms to put around an emoji; the emoji goes where the space is.
export const ARMS = [
  ['٩(', ')۶'],
  ['ヽ(', ')ﾉ'],
  ['┗(', ')┛'],
  ['(ノ', ')ノ'],
  ['ᕦ(', ')ᕤ'],
  ['(っ', ')っ']
]

// The draft with arms around it, if it's one emoji; otherwise the arms go
// around a 😊 at the end of the draft.
export function withArms(draft, arms) {
  const [left, right] = arms
  const trimmed = String(draft || '').trim()
  if(bigEmojiCount(trimmed) == 1) return left + trimmed + right
  return addToDraft(draft, left + '😊' + right)
}

// Adds a bit of text to the end of the draft, with a space between.
export function addToDraft(draft, addition) {
  const text = String(draft || '')
  if(!text.trim()) return addition
  return text.replace(/\s*$/, '') + ' ' + addition
}
