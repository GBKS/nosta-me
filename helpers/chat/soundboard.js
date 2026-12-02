import { isMuted } from '@/helpers/gm/sounds.js'

/*

The room's soundboard: eight silly sounds anyone in the room can play for
everyone who's there right now. They go out as live signals (see
presence.js), so they're heard once and never stored, and they're made with
the Web Audio API rather than audio files.

 */

export const SOUNDS = [
  { name: 'airhorn', emoji: '📯', label: 'Air horn', word: 'HONK!' },
  { name: 'rimshot', emoji: '🥁', label: 'Rimshot', word: 'ba-dum-tss' },
  { name: 'applause', emoji: '👏', label: 'Applause', word: 'clap clap!' },
  { name: 'boing', emoji: '🌀', label: 'Boing', word: 'BOING!' },
  { name: 'trombone', emoji: '🎺', label: 'Sad trombone', word: 'wah wah…' },
  { name: 'tada', emoji: '🎉', label: 'Ta-da', word: 'TA-DA!' },
  { name: 'crickets', emoji: '🦗', label: 'Crickets', word: '…' },
  { name: 'kiss', emoji: '💋', label: 'Kiss', word: 'mwah!' }
]

export const SOUND_NAMES = SOUNDS.map(sound => sound.name)

// Someone can play a sound this often, at most
export const COOLDOWN_MS = 1200

export function soundNamed(name) {
  return SOUNDS.find(sound => sound.name == name) || null
}

// 'sound:airhorn' and the like, for signals
export function soundState(name) {
  return 'sound:' + name
}

export function soundIn(state) {
  if(typeof state != 'string' || !state.startsWith('sound:')) return null
  const name = state.slice(6)
  return SOUND_NAMES.includes(name) ? name : null
}

// Keeps track of who played what when, so nobody can drown the room out.
export function createLimiter(cooldown = COOLDOWN_MS) {
  const last = new Map()
  return function allowed(key, now = Date.now()) {
    if(last.has(key) && now - last.get(key) < cooldown) return false
    last.set(key, now)
    return true
  }
}

// Making the sounds

let context = null
let noise = null

function audio() {
  if(isMuted()) return null
  try {
    context = context || new (window.AudioContext || window.webkitAudioContext)()
    if(context.state == 'suspended') context.resume()
    return context
  } catch(error) {
    return null
  }
}

function output(a, volume) {
  const gain = a.createGain()
  gain.gain.value = volume
  gain.connect(a.destination)
  return gain
}

// A note with an attack and a fall, optionally sliding to `slideTo`.
function note(a, to, { frequency, start = 0, duration = 0.3, type = 'sine', volume = 0.2, slideTo = null, attack = 0.01 }) {
  const oscillator = a.createOscillator()
  const gain = a.createGain()
  const at = a.currentTime + start
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, at)
  if(slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, at + duration)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.linearRampToValueAtTime(volume, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  oscillator.connect(gain).connect(to)
  oscillator.start(at)
  oscillator.stop(at + duration + 0.05)
  return oscillator
}

function noiseBuffer(a) {
  if(noise && noise.sampleRate == a.sampleRate) return noise
  noise = a.createBuffer(1, a.sampleRate, a.sampleRate)
  const data = noise.getChannelData(0)
  for(let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return noise
}

// A burst of filtered noise: claps, cymbals.
function hiss(a, to, { start = 0, duration = 0.1, volume = 0.3, filter = 'bandpass', frequency = 1500, q = 1 }) {
  const source = a.createBufferSource()
  source.buffer = noiseBuffer(a)
  const shape = a.createBiquadFilter()
  shape.type = filter
  shape.frequency.value = frequency
  shape.Q.value = q
  const gain = a.createGain()
  const at = a.currentTime + start
  gain.gain.setValueAtTime(volume, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  source.connect(shape).connect(gain).connect(to)
  source.start(at, Math.random() * 0.5)
  source.stop(at + duration + 0.05)
}

const makers = {
  airhorn(a, out) {
    for(const [start, duration] of [[0, 0.22], [0.27, 0.6]]) {
      for(const frequency of [440, 443, 554, 880]) {
        note(a, out, { frequency, start, duration, type: 'sawtooth', volume: 0.07, attack: 0.02 })
      }
    }
  },

  rimshot(a, out) {
    note(a, out, { frequency: 190, slideTo: 70, duration: 0.25, volume: 0.5 })
    note(a, out, { frequency: 150, slideTo: 55, start: 0.16, duration: 0.3, volume: 0.5 })
    hiss(a, out, { start: 0.42, duration: 0.9, volume: 0.25, filter: 'highpass', frequency: 6000 })
  },

  applause(a, out) {
    for(let i = 0; i < 46; i++) {
      hiss(a, out, { start: Math.random() * 1.6, duration: 0.06, volume: 0.25 + Math.random() * 0.2, frequency: 900 + Math.random() * 1600, q: 1.5 })
    }
  },

  boing(a, out) {
    const spring = note(a, out, { frequency: 140, slideTo: 420, duration: 0.9, type: 'triangle', volume: 0.3 })
    const wobble = a.createOscillator()
    const depth = a.createGain()
    wobble.frequency.value = 14
    depth.gain.value = 40
    wobble.connect(depth).connect(spring.frequency)
    wobble.start()
    wobble.stop(a.currentTime + 1)
  },

  trombone(a, out) {
    const low = a.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 1200
    low.connect(out)
    const notes = [[294, 0, 0.42], [277, 0.45, 0.42], [262, 0.9, 0.42], [247, 1.35, 1.2]]
    for(const [frequency, start, duration] of notes) {
      const horn = note(a, low, { frequency, start, duration, type: 'sawtooth', volume: 0.16, attack: 0.05 })
      if(start > 1) {
        const vibrato = a.createOscillator()
        const depth = a.createGain()
        vibrato.frequency.value = 6
        depth.gain.value = 6
        vibrato.connect(depth).connect(horn.frequency)
        vibrato.start(a.currentTime + start)
        vibrato.stop(a.currentTime + start + duration)
      }
    }
  },

  tada(a, out) {
    for(const frequency of [523.25, 659.25, 783.99]) note(a, out, { frequency, duration: 0.18, type: 'triangle', volume: 0.12 })
    for(const frequency of [523.25, 659.25, 783.99, 1046.5]) note(a, out, { frequency, start: 0.2, duration: 1.1, type: 'triangle', volume: 0.12 })
  },

  crickets(a, out) {
    for(let chirp = 0; chirp < 3; chirp++) {
      for(let i = 0; i < 4; i++) {
        note(a, out, { frequency: 4400, start: chirp * 0.55 + i * 0.045, duration: 0.03, volume: 0.08, attack: 0.004 })
      }
    }
  },

  kiss(a, out) {
    note(a, out, { frequency: 500, slideTo: 1500, duration: 0.12, volume: 0.25, attack: 0.005 })
    hiss(a, out, { start: 0.08, duration: 0.05, volume: 0.2, frequency: 3000 })
  },

  // Not on the board: the sounds of things being thrown (see throwing.js)
  whoosh(a, out) {
    hiss(a, out, { duration: 0.35, volume: 0.12, filter: 'bandpass', frequency: 900, q: 0.7 })
  },

  splat(a, out) {
    note(a, out, { frequency: 160, slideTo: 50, duration: 0.18, volume: 0.45, attack: 0.003 })
    hiss(a, out, { duration: 0.22, volume: 0.4, filter: 'lowpass', frequency: 1400 })
  },

  sparkle(a, out) {
    for(const [i, frequency] of [1568, 2093, 2637, 3136].entries()) {
      note(a, out, { frequency, start: i * 0.06, duration: 0.25, type: 'triangle', volume: 0.07 })
    }
  }
}

// One of SOUNDS, or one of the throwing sounds
export function playSound(name) {
  const a = audio()
  if(!a || !makers[name]) return
  makers[name](a, output(a, 0.9))
}
