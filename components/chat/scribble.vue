<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { COLORS, WIDTHS, simplify, toShared, toScreen, chalkiness } from '@/helpers/chat/scribble.js'
import { reducedMotion } from '@/helpers/chat/motion.js'

/*

The chalkboard behind a room's messages. Shows everyone's strokes, draws new
ones in as they arrive, and while `drawing` is on, turns your finger or
mouse into chalk. Finished strokes go out with 'stroke', in shared
coordinates (see helpers/chat/scribble.js).

 */

const props = defineProps({
  strokes: Array, // the visible ones, oldest first
  fresh: Object, // a Set of ids that arrived while you were here
  drawing: Boolean,
  color: Number,
  width: Number,
  now: Number
})

const emit = defineEmits(['stroke'])

const canvas = ref(null)
let context = null
let size = { width: 0, height: 0, ratio: 1 }
let current = null // the points of the stroke being drawn, in pixels
let observer = null
let frame = null

// How far each fresh stroke has been drawn in, 0 to 1
const progress = new Map()
const startedAt = new Map()
const DRAW_IN_MS = 550

function strokeWidth(index) {
  // A little thinner on small screens
  return WIDTHS[index] * Math.min(1, Math.max(0.6, Math.min(size.width, size.height) / 700))
}

function trace(points, color, widthIndex, alpha, upTo = 1) {
  const count = Math.max(1, Math.ceil(points.length * upTo))
  const shown = points.slice(0, count)
  context.globalAlpha = alpha
  context.strokeStyle = color
  context.fillStyle = color
  context.lineWidth = strokeWidth(widthIndex)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.shadowColor = color
  context.shadowBlur = 8

  if(shown.length == 1) {
    context.beginPath()
    context.arc(shown[0][0], shown[0][1], context.lineWidth / 2, 0, Math.PI * 2)
    context.fill()
    return
  }

  // Through the middles, so corners come out round like a hand-drawn line
  context.beginPath()
  context.moveTo(shown[0][0], shown[0][1])
  for(let i = 1; i < shown.length - 1; i++) {
    const [x, y] = shown[i]
    const [nx, ny] = shown[i + 1]
    context.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
  }
  const last = shown[shown.length - 1]
  context.lineTo(last[0], last[1])
  context.stroke()
}

function redraw() {
  if(!context) return
  context.setTransform(size.ratio, 0, 0, size.ratio, 0, 0)
  context.clearRect(0, 0, size.width, size.height)

  for(const stroke of props.strokes) {
    const upTo = progress.has(stroke.id) ? progress.get(stroke.id) : 1
    trace(toScreen(stroke.points, size.width, size.height), COLORS[stroke.color], stroke.width, chalkiness(stroke, props.now) * 0.9, upTo)
  }

  if(current) trace(current, COLORS[props.color], props.width, 1)
  context.globalAlpha = 1
  context.shadowBlur = 0
}

function animate() {
  frame = null
  const now = performance.now()
  let running = false
  for(const [id, value] of progress) {
    const start = startedAt.get(id)
    const next = Math.min(1, (now - start) / DRAW_IN_MS)
    if(next >= 1) {
      progress.delete(id)
      startedAt.delete(id)
    } else {
      progress.set(id, next)
      running = true
    }
  }
  redraw()
  if(running) frame = requestAnimationFrame(animate)
}

function resize() {
  const element = canvas.value
  if(!element) return
  const rect = element.getBoundingClientRect()
  size = { width: rect.width, height: rect.height, ratio: window.devicePixelRatio || 1 }
  element.width = Math.round(rect.width * size.ratio)
  element.height = Math.round(rect.height * size.ratio)
  redraw()
}

function pointOf(event) {
  const rect = canvas.value.getBoundingClientRect()
  return [event.clientX - rect.left, event.clientY - rect.top]
}

function onDown(event) {
  if(!props.drawing) return
  event.preventDefault()
  canvas.value.setPointerCapture(event.pointerId)
  current = [pointOf(event)]
  redraw()
}

function onMove(event) {
  if(!current) return
  current.push(pointOf(event))
  if(!frame) frame = requestAnimationFrame(() => { frame = null; redraw() })
}

function onUp() {
  if(!current) return
  const points = toShared(simplify(current), size.width, size.height)
  current = null
  redraw()
  emit('stroke', points)
}

// New strokes from others (and yours) draw themselves in
watch(() => props.strokes, (strokes) => {
  if(!reducedMotion()) {
    for(const stroke of strokes) {
      if(props.fresh && props.fresh.has(stroke.id) && !startedAt.has(stroke.id) && !stroke.drawnIn) {
        stroke.drawnIn = true
        progress.set(stroke.id, 0)
        startedAt.set(stroke.id, performance.now())
      }
    }
  }
  if(progress.size && !frame) frame = requestAnimationFrame(animate)
  else redraw()
})

watch(() => props.now, redraw)

onMounted(() => {
  context = canvas.value.getContext('2d')
  observer = new ResizeObserver(resize)
  observer.observe(canvas.value)
  resize()
})

onBeforeUnmount(() => {
  if(observer) observer.disconnect()
  if(frame) cancelAnimationFrame(frame)
})
</script>

<template>
  <canvas
    ref="canvas"
    class="chat-scribble"
    :class="{ '-drawing': drawing }"
    aria-hidden="true"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  />
</template>

<style scoped lang="scss">

.chat-scribble {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 0;
  pointer-events: none;

  &.-drawing {
    z-index: 3;
    pointer-events: auto;
    touch-action: none;
    cursor: crosshair;
  }
}

</style>
