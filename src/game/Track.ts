import { SURFACES } from './Tracks.ts'
import type { Surface, TrackDef } from './Tracks.ts'

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** From the edge of the road to the barrier: room for two wheels (m). */
export const VERGE = 1.7
/** How far the banks under a raised road reach out, for each metre up. */
export const BANK = 1.3
/** Road after the finish of an open stage, to stop on (m). */
const RUNOFF = 95
/**
 * The road at one point. `yaw` is the way it goes, as three.js turns things: forward is (sin, cos) in (x, z), and right of
 * that is (-cos, sin). Curvature is 1 / radius, and positive to the right, like every sideways distance.
 */
export interface Frame { x: number; z: number; yaw: number; curve: number; /** Height of the road (m), and how steeply it climbs. */ y: number; slope: number }
/** Where a track crosses itself: the middle of the bridge, the middle of the road underneath, and how far the deck reaches each way (m). */
export interface Bridge { over: number; under: number; span: number }
/** Height of the bridge, and how long the way up is (m). */
const HIGH = 5.8, RAMP = 46
/** A corner as driven: where it starts and ends (m), and its inside, 1 for right and -1 for left. */
export interface Bend { from: number; to: number; side: 1 | -1; radius: number }
type Spot = Pick<Frame, 'x' | 'z' | 'yaw' | 'curve'>
interface Piece extends Spot { s: number; length: number }

/**
 * The middle of the road, as exact straight lines and arcs. A lap is measured from its start line. An open stage is measured
 * from where its road begins, a little before the start line, and carries on for a while after the finish.
 */
export class Track {
  readonly def: TrackDef
  readonly length: number
  readonly half: number
  /** From the middle of the road to the barrier (m). */
  readonly edge: number
  readonly bends: Bend[] = []
  /** Evenly spaced points round the lap, `step` apart. */
  readonly points: Frame[]
  readonly step: number
  /** From one end to the other, and not a lap. */
  readonly open: boolean
  /** Where the start line is, and how far it is from there to the finish, or once round (m). */
  readonly line: number
  readonly goal: number
  readonly bridge?: Bridge
  private kerbs: [left: Uint8Array, right: Uint8Array]
  /** What the road is made of at each point. */
  private ground: Surface[]

  constructor(def: TrackDef) {
    this.def = def; this.half = def.half; this.edge = def.half + VERGE
    this.open = !!def.open
    const n = def.corners.length, legs = this.open ? n - 1 : n, at = (i: number) => def.corners[(i + n) % n]
    const way = def.corners.map(([x, z], i) => { const [u, w] = at(i + 1); return { yaw: Math.atan2(u - x, w - z), length: Math.hypot(u - x, w - z) } })
    // How far each corner's arc starts before the corner itself.
    const cut = def.corners.map(([, , r], i) => this.open && (!i || i === n - 1) ? 0 : r * Math.tan(Math.abs(wrap(way[i].yaw - way[(i + n - 1) % n].yaw)) / 2))
    const pieces: Piece[] = []
    let s = this.open ? 0 : -(def.start - cut[0])
    for (let i = 0; i < legs; i++) {
      const [x, z] = at(i), { yaw, length } = way[i], next = (i + 1) % n, straight = length - cut[i] - cut[next]
      if (straight < 0) throw new Error(`${def.name}: corners ${i} and ${next} overlap by ${(-straight).toFixed(1)} m`)
      const sx = Math.sin(yaw), cz = Math.cos(yaw)
      pieces.push({ s, length: straight, x: x + sx * cut[i], z: z + cz * cut[i], yaw, curve: 0 }); s += straight
      if (this.open && next === n - 1) break
      const turn = -wrap(way[next].yaw - yaw), r = at(next)[2], side = Math.sign(turn) as 1 | -1, arc = Math.abs(turn) * r
      pieces.push({ s, length: arc, x: x + sx * (length - cut[next]), z: z + cz * (length - cut[next]), yaw, curve: side / r })
      this.bends.push({ from: s, to: s + arc, side, radius: r }); s += arc
    }
    this.length = s - pieces[0].s
    this.line = this.open ? def.start : 0; this.goal = this.open ? this.length - def.start - RUNOFF : this.length
    const count = Math.round(this.length / 16) * 16 // the racing line is found at 1/16 of the detail, then 1/8, and so on
    this.step = this.length / count
    const flat = Array.from({ length: count }, (_, i) => {
      let d = i * this.step
      if (d > s) d -= this.length
      return along(pieces.findLast(p => p.s <= d + 1e-9)!, d)
    })
    if (def.bridge) this.bridge = this.cross(flat)
    const rise = Array.from({ length: count }, (_, i) => this.climb(i * this.step))
    this.points = flat.map((p, i) => ({ ...p, y: rise[i], slope: (rise[this.wrap(i + 1, count)] - rise[this.wrap(i - 1, count)]) / (2 * this.step) }))
    this.ground = Array.from({ length: count }, (_, i) => { const t = i / count; return def.zones?.find(([from, to]) => t >= from && t < to)?.[2] ?? def.surface })
    this.kerbs = [new Uint8Array(count), new Uint8Array(count)]
    if (def.kerbs) for (const b of this.bends) { // round the inside, and along the outside on the way out
      this.paint(b.side, b.from - 3, b.to + 3)
      this.paint(-b.side as 1 | -1, b.to - 1, b.to + 13)
    }
  }
  private paint(side: 1 | -1, from: number, to: number) { for (let s = from; s <= to; s += this.step / 2) this.kerbs[side > 0 ? 1 : 0][this.index(s)] = 1 }
  /** Finds where the road crosses itself. The bridge is the second time round, unless the track says it's the first. */
  private cross(points: Spot[]): Bridge {
    const n = points.length, apart = 60 / this.step
    let best = Infinity, a = 0, b = 0
    for (let i = 0; i < n; i++) for (let j = i + apart; j < Math.min(n, i + n - apart); j++) { const d = Math.hypot(points[i].x - points[Math.floor(j)].x, points[i].z - points[Math.floor(j)].z); if (d < best) { best = d; a = i; b = Math.floor(j) } }
    if (best > 2) throw new Error(`${this.def.name}: the road doesn't cross itself`)
    if (this.def.bridge === 'first') [a, b] = [b, a]
    return { over: b * this.step, under: a * this.step, span: (this.edge + 0.6) / Math.abs(Math.sin(points[a].yaw - points[b].yaw)) + 2 }
  }
  /** Height of the road: up over the bridge, and over each crest. */
  private climb(s: number) {
    const ease = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u) }
    let y = 0
    if (this.bridge) y = HIGH * ease((RAMP + this.bridge.span - Math.abs(this.gap(this.bridge.over, s))) / RAMP)
    for (const [at, high, long] of this.def.crests ?? []) y += high * ease(1 - Math.abs(this.gap(at * this.length, s)) / (long / 2))
    return y
  }
  private wrap(i: number, n: number) { return this.open ? clamp(i, 0, n - 1) : (i + n) % n }
  /** One of `points`: round again past the end of a lap, or the last one of an open stage. */
  point(i: number) { return this.points[this.wrap(i, this.points.length)] }
  /** The nearest of `points`. */
  index(s: number) { const n = this.points.length, i = Math.round(s / this.step); return this.open ? clamp(i, 0, n - 1) : ((i % n) + n) % n }
  kerb(s: number, side: number) { return this.kerbs[side > 0 ? 1 : 0][this.index(s)] === 1 }
  surface(s: number) { return this.ground[this.index(s)] }
  /** Whether a place on the road is under the bridge. */
  beneath(s: number, more = 0) { return !!this.bridge && Math.abs(this.gap(this.bridge.under, s)) < this.edge + 2 + more }
  /** Whether a place on the road is in the tunnel, or that much `before` it or `after` it (m). */
  inside(s: number, before = 0, after = before) { const { tunnel } = this.def, t = this.lap(s); return !!tunnel && t > tunnel[0] * this.length - before && t < tunnel[1] * this.length + after }
  /** Whether whatever is over the road has to be seen through, for a car at `s`. */
  covered(s: number) { return this.beneath(s, 4) || this.inside(s, 13, 7) }
  /** An arrow board on the outside of a corner, `along` metres from its middle. It faces the road, and `way` is 1 if the arrow points to the board's own right (+x), or -1. */
  board(b: Bend, along: number) {
    const out = -b.side, p = this.beside((b.from + b.to) / 2 + along * Math.min(1, (b.to - b.from) / 16), out * (this.edge + 1.25))
    return { ...p, yaw: p.yaw + out * Math.PI / 2, way: b.side }
  }
  /** Distance round the lap, from 0 up to its length. */
  lap(s: number) { return this.open ? clamp(s, 0, this.length - 1e-6) : ((s % this.length) + this.length) % this.length }
  at(s: number): Frame {
    const u = this.lap(s) / this.step, i = Math.floor(u), t = u - i, a = this.point(i), b = this.point(i + 1), mix = (p: number, q: number) => p + (q - p) * t
    if (a === b) return { ...a, x: a.x + Math.sin(a.yaw) * t * this.step, z: a.z + Math.cos(a.yaw) * t * this.step }
    return { x: mix(a.x, b.x), z: mix(a.z, b.z), yaw: a.yaw + wrap(b.yaw - a.yaw) * t, curve: t < 0.5 ? a.curve : b.curve, y: mix(a.y, b.y), slope: mix(a.slope, b.slope) }
  }
  /** A place beside the middle of the road: `d` to the right. */
  beside(s: number, d: number) { const f = this.at(s); return { x: f.x - Math.cos(f.yaw) * d, z: f.z + Math.sin(f.yaw) * d, yaw: f.yaw, y: f.y } }
  /** Where a point is on the road. It only looks near `hint`, so a car can't jump to another street that passes close by. */
  locate(x: number, z: number, hint: number) {
    const n = this.points.length, from = this.index(hint)
    let best = Infinity, near = from
    for (let k = -10; k <= 10; k++) {
      const i = this.wrap(from + k, n), p = this.points[i], d = (p.x - x) ** 2 + (p.z - z) ** 2
      if (d < best) { best = d; near = i }
    }
    const p = this.points[near], s = near * this.step + clamp((x - p.x) * Math.sin(p.yaw) + (z - p.z) * Math.cos(p.yaw), -this.step, this.step), f = this.at(s)
    return { s: this.lap(s), d: -(x - f.x) * Math.cos(f.yaw) + (z - f.z) * Math.sin(f.yaw), frame: f }
  }
  /** Metres from the middle of the road, anywhere on the lap. */
  distance(x: number, z: number) { let best = Infinity; for (const p of this.points) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2); return Math.sqrt(best) }
  /** Metres of space beside the road and the banks that hold it up: less than 0 is on it. */
  room(x: number, z: number) { let best = Infinity; for (const p of this.points) best = Math.min(best, Math.hypot(p.x - x, p.z - z) - p.y * BANK); return best - this.edge }
  /** What a co-driver would say: the next corner, and anything else in the way, up to `ahead` metres off. A 1 is nearly a hairpin, and a 6 is hardly there. */
  note(s: number, ahead: number): { side: 1 | -1; grade: number; turn: number } | undefined {
    let near = ahead, next: Bend | undefined
    for (const b of this.bends) { const d = this.gap(s, b.from); if (d > -4 && d < near && !(this.open && b.from > this.line + this.goal)) { near = d; next = b } }
    if (!next) return
    return { side: next.side, grade: [16, 20, 24, 30, 44].filter(r => next.radius >= r).length + 1, turn: (next.to - next.from) / next.radius }
  }
  hazard(s: number, ahead: number): string {
    const { zones = [], crests = [] } = this.def, all: [at: number, what: string][] = crests.map(([at]) => [at * this.length - 14, 'Jump'])
    for (const [from, , what] of zones) if (what === 'water' || what === 'mud' || what === 'ice') all.push([from * this.length, SURFACES[what].name])
    if (this.def.tunnel) all.push([this.def.tunnel[0] * this.length, 'Tunnel'])
    if (this.bridge) all.push([this.bridge.over - this.bridge.span - RAMP, 'Bridge'])
    let near = ahead, name = ''
    for (const [at, what] of all) { const d = this.gap(s, at); if (d > -6 && d < near) { near = d; name = what } }
    return name
  }
  /** Shortest way round from one distance to another: ahead is positive. */
  gap(from: number, to: number) { if (this.open) return to - from; const g = this.lap(to - from); return g > this.length / 2 ? g - this.length : g }
}

function along(p: Piece, s: number): Spot {
  const t = s - p.s, yaw = p.yaw - p.curve * t
  if (!p.curve) return { x: p.x + Math.sin(yaw) * t, z: p.z + Math.cos(yaw) * t, yaw, curve: 0 }
  const r = 1 / p.curve, cx = p.x - Math.cos(p.yaw) * r, cz = p.z + Math.sin(p.yaw) * r
  return { x: cx + Math.cos(yaw) * r, z: cz - Math.sin(yaw) * r, yaw, curve: p.curve }
}

/** The way round that bends least, as metres right of the middle at each point, and how tight it is there. All the rivals share it. */
export interface RacingLine { track: Track; offset: Float32Array; curve: Float32Array }
const lines = new WeakMap<Track, RacingLine>()
/** Runs work that comes in slices all the way to the end. */
export function finish<T>(work: Generator<void, T>) { for (;;) { const r = work.next(); if (r.done) return r.value } }
export const racingLine = (track: Track) => finish(plot(track))
/** Finds a track's racing line, in slices of a millisecond or so, and remembers it. */
export function* plot(track: Track): Generator<void, RacingLine> {
  const known = lines.get(track)
  if (known) return known
  const { points, half, open } = track, n = points.length, near = (i: number, of: number) => open ? clamp(i, 0, of - 1) : (i + of) % of
  const right = points.map(p => [-Math.cos(p.yaw), Math.sin(p.yaw)])
  // Onto the kerbs where there are any, and off the pavement where there aren't.
  const limit = (i: number, side: number) => track.kerb(i * track.step, side) ? half - 0.35 : half - 1.2
  let d = new Float64Array(n), every = 16
  for (; every >= 2; every /= 2) {
    const m = n / every, x = new Float64Array(m), z = new Float64Array(m)
    const place = (j: number) => { const i = j * every; x[j] = points[i].x + right[i][0] * d[i]; z[j] = points[i].z + right[i][1] * d[i] }
    // The middle of every real corner is on its inside kerb. The rest of the line swings out to suit.
    const pins = new Set<number>()
    for (const b of track.bends) if ((b.to - b.from) / b.radius > 0.6) { const j = Math.round(track.index((b.from + b.to) / 2) / every) % m; pins.add(j); d[j * every] = b.side * limit(j * every, b.side) }
    for (let j = 0; j < m; j++) place(j)
    for (let pass = 0; pass < 1500; pass++) { if (pass % 50 === 0) yield; for (let j = 0; j < m; j++) if (!pins.has(j)) { // slide each point sideways to where the bending round it is least
      const a = near(j - 2, m), b = near(j - 1, m), c = near(j + 1, m), e = near(j + 2, m), i = j * every
      const gx = x[a] - 4 * x[b] + 6 * x[j] - 4 * x[c] + x[e], gz = z[a] - 4 * z[b] + 6 * z[j] - 4 * z[c] + z[e]
      d[i] = clamp(d[i] - (gx * right[i][0] + gz * right[i][1]) / 6, -limit(i, -1), limit(i, 1)); place(j)
    } }
    const fine = new Float64Array(n) // fill in between for the next pass
    for (let i = 0; i < n; i++) { const j = Math.floor(i / every) * every, t = (i - j) / every; fine[i] = d[j] * (1 - t) + d[near(j + every, n)] * t }
    d = fine
  }
  const spot = (i: number) => { const k = near(i, n); return [points[k].x + right[k][0] * d[k], points[k].z + right[k][1] * d[k]] }
  const line = { track, offset: Float32Array.from(d), curve: Float32Array.from({ length: n }, (_, i) => { // how far the line turns over 8 m
    if (open && (i < 4 || i > n - 5)) return 0
    const [ax, az] = spot(i - 4), [bx, bz] = spot(i), [cx, cz] = spot(i + 4)
    return Math.abs(wrap(Math.atan2(cx - bx, cz - bz) - Math.atan2(bx - ax, bz - az))) / (Math.hypot(cx - ax, cz - az) / 2)
  }) }
  lines.set(track, line)
  return line
}
