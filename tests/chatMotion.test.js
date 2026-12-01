import { describe, it, expect } from 'vitest'
import { springValues, springAnimation, burstPoints } from '@/helpers/chat/motion.js'

describe('springs', () => {
  it('starts where asked and ends exactly on target', () => {
    const values = springValues({ from: 0.4, to: 1 })
    expect(values[0]).toBe(0.4)
    expect(values[values.length - 1]).toBe(1)
  })

  it('overshoots when bouncy and settles within a second', () => {
    const values = springValues({ from: 0, to: 1, stiffness: 420, damping: 12 })
    expect(Math.max(...values)).toBeGreaterThan(1.05)
    expect(values.length).toBeLessThan(60)
  })

  it('does not overshoot when heavily damped', () => {
    const values = springValues({ from: 0, to: 1, stiffness: 100, damping: 40 })
    expect(Math.max(...values)).toBeLessThanOrEqual(1)
  })

  it('gives up after maxSeconds', () => {
    expect(springValues({ stiffness: 50, damping: 0.1, maxSeconds: 1 }).length).toBeLessThanOrEqual(61)
  })

  it('turns a spring into keyframes and a duration', () => {
    const { keyframes, duration } = springAnimation(v => ({ transform: `scale(${v})` }), { from: 0, to: 1 })
    expect(keyframes[0]).toEqual({ transform: 'scale(0)' })
    expect(keyframes[keyframes.length - 1]).toEqual({ transform: 'scale(1)' })
    expect(duration).toBe(Math.round((keyframes.length - 1) * 1000 / 60))
  })
})

describe('burst shape', () => {
  it('alternates long spikes and short notches', () => {
    const points = burstPoints(4, 50, 20).split(' ').map(p => p.split(',').map(Number))
    expect(points).toHaveLength(8)
    const lengths = points.map(([x, y]) => Math.round(Math.hypot(x, y)))
    expect(lengths.filter((_, i) => i % 2 == 1)).toEqual([20, 20, 20, 20])
    lengths.filter((_, i) => i % 2 == 0).forEach(length => expect(length).toBeGreaterThan(20))
  })
})
