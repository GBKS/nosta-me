/*

Playful motion for chat: springs that squash and overshoot instead of easing,
drawn impact bursts, and sound-effect lettering for the big moments. The
feel is borrowed from Sakuga VFX (github.com/finktheartist/sakuga-vfx), the
code is our own.

A spring is simulated once, ahead of time, and turned into keyframes for the
Web Animations API. The browser then runs it on the GPU like any other
transform animation; nothing is computed per frame. Effects are short-lived
elements on their own layer that remove themselves when done.

People who asked their system for less motion get none of this.

 */

const NS = 'http://www.w3.org/2000/svg'

// Positions of a damped spring going from `from` to `to`, one per frame,
// until it has settled (or `maxSeconds` is up). The last value is `to`.
export function springValues({ from = 0, to = 1, velocity = 0, stiffness = 380, damping = 14, mass = 1, fps = 60, maxSeconds = 2 } = {}) {
  const dt = 1 / fps
  const values = [from]
  let x = from
  let v = velocity
  const span = Math.abs(to - from) || 1

  for(let i = 0; i < maxSeconds * fps; i++) {
    // Semi-implicit Euler, small steps so it stays stable
    for(let j = 0; j < 4; j++) {
      const force = -stiffness * (x - to) - damping * v
      v += (force / mass) * (dt / 4)
      x += v * (dt / 4)
    }
    values.push(x)
    if(Math.abs(x - to) < span * 0.005 && Math.abs(v) < span * 0.05) break
  }

  values[values.length - 1] = to
  return values
}

// Keyframes for a spring: `frame(value)` turns a position into a keyframe.
export function springAnimation(frame, options = {}) {
  const values = springValues(options)
  return {
    keyframes: values.map(frame),
    duration: Math.round((values.length - 1) * 1000 / (options.fps || 60))
  }
}

export function reducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch(error) {
    return false
  }
}

function play(element, { keyframes, duration }, options = {}) {
  if(!element || !element.animate || reducedMotion()) return null
  return element.animate(keyframes, { duration, easing: 'linear', ...options })
}

// Pops an element in: from small to its size, overshooting a little. Uses
// the `scale` property, so it works on elements placed with a transform.
export function pop(element, { from = 0.4, stiffness = 420, damping = 16, origin } = {}) {
  if(origin) element.style.transformOrigin = origin
  return play(element, springAnimation(v => ({ scale: String(v), opacity: Math.min(1, 0.3 + v) }), { from, to: 1, stiffness, damping }))
}

// A message flying out of the composer: up from below and springing into place.
export function launch(element, { distance = 60 } = {}) {
  return play(element, springAnimation(v => ({
    transform: `translateY(${(1 - v) * distance}px) scale(${0.6 + 0.4 * v}, ${0.5 + 0.5 * v})`,
    opacity: Math.min(1, v * 2)
  }), { from: 0, to: 1, stiffness: 300, damping: 15 }))
}

// A little rock back and forth, for something that wants attention.
export function wobble(element) {
  return play(element, springAnimation(v => ({ transform: `rotate(${(1 - v) * 18}deg) scale(${1 + (1 - v) * 0.2})` }), { from: 0, to: 1, velocity: 6, stiffness: 300, damping: 7 }))
}

// Squash on press, and a springy release that overshoots back to shape.
// Use as v-squash on buttons.
export const vSquash = {
  mounted(element) {
    const down = () => {
      if(reducedMotion() || element.disabled) return
      element._squash && element._squash.cancel()
      element._squash = element.animate([
        { transform: 'scale(1, 1)' },
        { transform: 'scale(1.1, 0.82)' }
      ], { duration: 90, easing: 'ease-out', fill: 'forwards' })
    }
    const up = () => {
      if(!element._squash) return
      element._squash.cancel()
      element._squash = null
      play(element, springAnimation(v => ({ transform: `scale(${1.1 - 0.1 * v}, ${0.82 + 0.18 * v})` }), { from: 0, to: 1, stiffness: 520, damping: 11 }))
    }
    element.addEventListener('pointerdown', down)
    element.addEventListener('pointerup', up)
    element.addEventListener('pointerleave', up)
    element._squashOff = () => {
      element.removeEventListener('pointerdown', down)
      element.removeEventListener('pointerup', up)
      element.removeEventListener('pointerleave', up)
    }
  },
  unmounted(element) {
    if(element._squashOff) element._squashOff()
  }
}

// A short hard shake, for big moments. `strength` in pixels.
export function shake(element, strength = 8) {
  if(!element) return null
  const frames = []
  for(let i = 0; i <= 10; i++) {
    const fade = 1 - i / 10
    const x = i == 10 ? 0 : (i % 2 ? -1 : 1) * strength * fade * (0.6 + Math.random() * 0.4)
    const y = i == 10 ? 0 : (Math.random() - 0.5) * strength * fade
    frames.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` })
  }
  return play(element, { keyframes: frames, duration: 420 })
}

// Points along a thrown arc: out at `angle` with `speed`, pulled down by
// `gravity`, for `seconds`. Positions relative to the start.
export function arcPoints({ angle, speed, gravity = 900, seconds = 0.9, steps = 12 }) {
  const points = []
  for(let i = 0; i <= steps; i++) {
    const t = (i / steps) * seconds
    points.push({
      x: Math.cos(angle) * speed * t,
      y: Math.sin(angle) * speed * t + 0.5 * gravity * t * t
    })
  }
  return points
}

// The middle of an element on screen.
export function centerOf(element) {
  const rect = element.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

// A spiky star outline, the shape of a drawn impact.
export function burstPoints(spikes, outer, inner, jitter = () => 0.5) {
  const points = []
  for(let i = 0; i < spikes * 2; i++) {
    const angle = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2
    const radius = i % 2 == 0 ? outer * (0.8 + jitter() * 0.35) : inner
    points.push((Math.cos(angle) * radius).toFixed(1) + ',' + (Math.sin(angle) * radius).toFixed(1))
  }
  return points.join(' ')
}

// The outline of a splat: a lumpy circle, smoothed through the middles.
export function splatPath(radius, random = Math.random, lumps = 14) {
  const points = []
  for(let i = 0; i < lumps; i++) {
    const angle = i / lumps * Math.PI * 2
    const r = radius * (i % 2 ? 0.7 + random() * 0.2 : 0.95 + random() * 0.35)
    points.push([Math.cos(angle) * r, Math.sin(angle) * r])
  }
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const start = middle(points[lumps - 1], points[0])
  let d = `M${start[0].toFixed(1)} ${start[1].toFixed(1)}`
  for(let i = 0; i < lumps; i++) {
    const end = middle(points[i], points[(i + 1) % lumps])
    d += ` Q${points[i][0].toFixed(1)} ${points[i][1].toFixed(1)} ${end[0].toFixed(1)} ${end[1].toFixed(1)}`
  }
  return d + 'Z'
}

// Effects drawn on a layer over the room: bursts, speed lines, lettering.
export function createFx(root) {
  function add(className) {
    const element = document.createElement('div')
    element.className = 'fx ' + className
    root.appendChild(element)
    return element
  }

  function done(animation, element) {
    if(!animation) return element.remove()
    animation.onfinish = () => element.remove()
    animation.oncancel = animation.onfinish
  }

  return {
    // A drawn impact star that snaps open and fades.
    burst({ x, y, size = 90, color = '#ffe08a', spikes = 11 }) {
      if(reducedMotion()) return
      const element = add('fx-burst')
      const half = size / 2
      const svg = document.createElementNS(NS, 'svg')
      svg.setAttribute('viewBox', `${-half} ${-half} ${size} ${size}`)
      svg.setAttribute('width', size)
      svg.setAttribute('height', size)
      const star = document.createElementNS(NS, 'polygon')
      star.setAttribute('points', burstPoints(spikes, half * 0.92, half * 0.45, Math.random))
      star.setAttribute('fill', color)
      star.setAttribute('stroke', '#2a1a10')
      star.setAttribute('stroke-width', '3')
      star.setAttribute('stroke-linejoin', 'round')
      svg.appendChild(star)
      element.appendChild(svg)

      const at = `translate(${x - half}px, ${y - half}px)`
      const spin = (Math.random() - 0.5) * 30
      done(element.animate([
        { transform: `${at} scale(0.2) rotate(${spin}deg)`, opacity: 1 },
        { transform: `${at} scale(1.1) rotate(${spin + 8}deg)`, opacity: 1, offset: 0.35 },
        { transform: `${at} scale(1.25) rotate(${spin + 12}deg)`, opacity: 0 }
      ], { duration: 380, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }), element)
    },

    // Short speed lines shooting away from a point, at `angle` (radians).
    lines({ x, y, angle = -Math.PI / 2, count = 5, length = 34, spread = 0.9, color = 'white' }) {
      if(reducedMotion()) return
      for(let i = 0; i < count; i++) {
        const element = add('fx-line')
        element.style.width = length + 'px'
        element.style.background = color
        const a = angle + (i / Math.max(1, count - 1) - 0.5) * spread
        const deg = a * 180 / Math.PI
        const start = `translate(${x}px, ${y}px) rotate(${deg}deg)`
        done(element.animate([
          { transform: `${start} translateX(8px) scaleX(0.2)`, opacity: 1 },
          { transform: `${start} translateX(${24 + length}px) scaleX(1)`, opacity: 0 }
        ], { duration: 320 + Math.random() * 120, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' }), element)
      }
    },

    // Things (emoji) thrown out of a point, falling as they go.
    particles({ x, y, items, count = 8, size = 28, speed = 420, spread = Math.PI * 1.2, angle = -Math.PI / 2, gravity = 900, seconds = 0.9 }) {
      if(reducedMotion()) return
      for(let i = 0; i < count; i++) {
        const element = add('fx-particle')
        element.textContent = items[i % items.length]
        element.style.fontSize = Math.round(size * (0.75 + Math.random() * 0.5)) + 'px'
        const a = angle + (Math.random() - 0.5) * spread
        const points = arcPoints({ angle: a, speed: speed * (0.6 + Math.random() * 0.6), gravity, seconds })
        const turn = (Math.random() - 0.5) * 360
        const frames = points.map((point, j) => {
          const progress = j / (points.length - 1)
          return {
            transform: `translate(${(x + point.x - size / 2).toFixed(1)}px, ${(y + point.y - size / 2).toFixed(1)}px) rotate(${(turn * progress).toFixed(0)}deg) scale(${progress < 0.15 ? 0.4 + progress * 4 : 1})`,
            opacity: progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3
          }
        })
        done(element.animate(frames, { duration: seconds * 1000, easing: 'linear' }), element)
      }
    },

    // Something (an emoji) flying from one point to another along a curve.
    // `fall` makes it drop like a stone instead; `vanish` fades it at the end.
    // `onArrive` runs when it gets there, right away with reduced motion.
    // `spin` turns it that many degrees on the way, for things thrown.
    fly({ from, to, emoji, size = 44, duration = 700, lift = 80, fall = false, vanish = false, spin = 0, onArrive }) {
      if(reducedMotion()) {
        if(onArrive) onArrive()
        return
      }
      const element = add('fx-carrier')
      element.textContent = emoji
      element.style.fontSize = size + 'px'
      // Emoji animals look left; flip the ones going right
      const flip = !spin && to.x > from.x ? -1 : 1
      const control = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - lift }
      const frames = []
      const steps = 16
      for(let i = 0; i <= steps; i++) {
        const t = i / steps
        let x, y
        if(fall) {
          x = from.x + (to.x - from.x) * t
          y = from.y + (to.y - from.y) * t * t
        } else {
          x = (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * control.x + t * t * to.x
          y = (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * control.y + t * t * to.y
        }
        // A little flap or wobble on the way
        const tilt = spin ? spin * t : fall ? 0 : Math.sin(t * Math.PI * 6) * 8
        frames.push({
          transform: `translate(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px) scaleX(${flip}) rotate(${tilt.toFixed(1)}deg)`,
          opacity: vanish && t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1
        })
      }
      const animation = element.animate(frames, { duration, easing: 'linear' })
      done(animation, element)
      if(onArrive) animation.addEventListener('finish', onArrive)
    },

    // A splat of something (a tomato, a pie) that hits, sticks for `stay`
    // ms and slides off.
    splat({ x, y, size = 80, color = '#e2462c', stay = 600 }) {
      if(reducedMotion()) return
      const element = add('fx-splat')
      const half = size / 2
      const svg = document.createElementNS(NS, 'svg')
      svg.setAttribute('viewBox', `${-half} ${-half} ${size} ${size}`)
      svg.setAttribute('width', size)
      svg.setAttribute('height', size)
      const blob = document.createElementNS(NS, 'path')
      blob.setAttribute('d', splatPath(half * 0.62, Math.random))
      blob.setAttribute('fill', color)
      blob.setAttribute('stroke', 'rgba(42, 26, 16, 0.55)')
      blob.setAttribute('stroke-width', String(Math.max(2, size / 60)))
      svg.appendChild(blob)
      // Drops flung around it
      for(let i = 0; i < 7; i++) {
        const angle = Math.random() * Math.PI * 2
        const distance = half * (0.7 + Math.random() * 0.25)
        const drop = document.createElementNS(NS, 'circle')
        drop.setAttribute('cx', (Math.cos(angle) * distance).toFixed(1))
        drop.setAttribute('cy', (Math.sin(angle) * distance).toFixed(1))
        drop.setAttribute('r', (size * (0.02 + Math.random() * 0.035)).toFixed(1))
        drop.setAttribute('fill', color)
        svg.appendChild(drop)
      }
      element.appendChild(svg)

      const at = `translate(${x - half}px, ${y - half}px)`
      const turn = Math.round(Math.random() * 360)
      const total = 160 + stay + 700
      done(element.animate([
        { transform: `${at} rotate(${turn}deg) scale(0.2, 0.2)`, opacity: 1 },
        { transform: `${at} rotate(${turn}deg) scale(1.15, 0.9)`, opacity: 1, offset: 100 / total },
        { transform: `${at} rotate(${turn}deg) scale(1, 1)`, opacity: 1, offset: 160 / total },
        { transform: `${at} rotate(${turn}deg) scale(1, 1)`, opacity: 1, offset: (160 + stay) / total },
        { transform: `translate(${x - half}px, ${y - half + size * 0.5}px) rotate(${turn}deg) scale(0.95, 1.2)`, opacity: 0 }
      ], { duration: total, easing: 'ease-in' }), element)
    },

    // A sound effect word, slapped on with a spring and a tilt.
    lettering({ x, y, text, color = '#ffd45e', size = 40, tilt = -10, rise = 40 }) {
      if(reducedMotion()) return
      const element = add('fx-word')
      element.textContent = text
      element.style.fontSize = size + 'px'
      element.style.color = color
      const width = element.offsetWidth
      const height = element.offsetHeight
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, x - width / 2))
      const top = y - height / 2
      const spring = springValues({ from: 0, to: 1, stiffness: 460, damping: 12 })
      const frames = spring.map((v, i) => ({
        transform: `translate(${left}px, ${top - rise * (i / spring.length)}px) rotate(${tilt}deg) scale(${v})`,
        opacity: 1
      }))
      const hold = frames[frames.length - 1].transform
      const springMs = spring.length * 1000 / 60
      const total = springMs + 700
      const at = springMs / total
      frames.forEach((frame, i) => { frame.offset = (i / (frames.length - 1)) * at })
      frames.push({ transform: hold, opacity: 1, offset: Math.min(0.95, at + 0.25) })
      frames.push({ transform: `translate(${left}px, ${top - rise - 20}px) rotate(${tilt}deg) scale(1.05)`, opacity: 0, offset: 1 })
      done(element.animate(frames, { duration: total, easing: 'linear' }), element)
    }
  }
}
