import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, SphereGeometry, TorusGeometry, Vector2 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { roundel } from './roundel'
import { Batch, flat, shade } from './Shapes'
import type { Material } from 'three'
import type { Colour, Place } from './Shapes'
import type { Car, CarDef, Model } from './game/Car'
import type { Surface } from './game/Tracks'

const DARK = 0x26272d, BLACK = 0x15161a, CHROME = 0xd3d8dd, STEEL = 0x8f959d, CREAM = 0xf3ead6, YELLOW = 0xffbe3d, SMOKE = 0x223240, LEATHER = 0x8a5533, RED = 0xd8352c
const BODY = 0xffffff // in the painted parts, white is whatever colour the car is
const WHEEL = 0.39, AXLES = [-1.4, 1.42], ARCH = 0.455, WELL = 0.55 // radius of a wheel, where they are, the hole each sits in, and how deep that goes (m from the middle)

type V = [x: number, y: number, z: number]
type Keys = number | [at: number, value: number][]
type Line = (at: number) => number
const pair = (f: (side: number) => void) => { f(-1); f(1) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n))
/** A smooth line through some points that never overshoots them. */
function line(keys: Keys): Line {
  if (typeof keys === 'number') return () => keys
  const n = keys.length, d = keys.slice(1).map(([x, y], i) => (y - keys[i][1]) / (x - keys[i][0]))
  const m = keys.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]))
  return at => {
    if (at <= keys[0][0]) return keys[0][1]
    if (at >= keys[n - 1][0]) return keys[n - 1][1]
    const i = keys.findIndex(([x]) => x > at) - 1, w = keys[i + 1][0] - keys[i][0], t = (at - keys[i][0]) / w, u = 1 - t
    return keys[i][1] * (1 + 2 * t) * u * u + m[i] * w * t * u * u + keys[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * w * t * t * u
  }
}

/** The lines a body is drawn from, each along the car from back to front (m). */
interface Lines {
  z: [back: number, front: number]
  /** Half the width at its widest, the sill, where the sides turn into the top, and the height along the middle. */
  waist: Keys; low: Keys; shoulder: Keys; deck: Keys
  /** How square the shoulders are, how far the sides lean in, and how much the arches swell. */
  square: number; lean: number; flare?: number
  /** Raised front wings, and how far out they are. */
  wing?: [x: number, height: Keys]
  /** The cockpit, from back to front. */
  pit: [number, number]
  /** Where the wheels are, back and front, and how far out, if not in the usual places. */
  axles?: number[]; track?: number
}
/** The glass and roof on top. `sides`, `rear` and `screen` are where the windows are. */
interface Top { z: [number, number]; height: Keys; base: Keys; edge: Keys; rear?: [number, number]; screen: [number, number]; sides: [number, number][]; /** A roof that isn't the colour of the car. */ cap?: number }
type Pick = (k: number, j: number) => [Batch, Colour]

/** Everything that goes into a car, sorted by what it is made of. */
class Kit {
  /** Painted, matt, shiny, and see-through. */
  paint = new Batch(); trim = new Batch(); shine = new Batch(); glass = new Batch()
  head = new Batch(); tail = new Batch()
  badges: { p: number[]; uv: number[] } = { p: [], uv: [] }
  axles = AXLES; track = 0.84; end = -2.1
  private lines!: Lines
  private waist!: Line; private low!: Line; private shoulder!: Line; private deck!: Line; private wing!: Line
  private roof?: { height: Line; base: Line; edge: Line }

  /** Half the width of the body at a height. */
  side = (y: number, z: number) => {
    const lo = this.low(z), hi = this.shoulder(z), mid = mix(lo, hi, 0.58), w = this.waist(z) + (this.lines.flare ?? 0) * this.axles.reduce((n, a) => n + Math.exp(-(((z - a) / 0.42) ** 2)), 0)
    return w - (y < mid ? 0.07 * ((mid - y) / (mid - lo)) ** 2 : this.lines.lean * Math.min(1, (y - mid) / (hi - mid)) ** 2)
  }
  /** Height of the bodywork, without the roof. */
  top = (x: number, z: number) => {
    const s = this.shoulder(z), edge = this.side(s, z), u = Math.min(1, Math.abs(x) / edge), p = this.lines.square
    return s + (this.deck(z) - s) * (1 - u ** p) ** (1 / p) + this.wing(z) * Math.exp(-(((Math.abs(x) - (this.lines.wing?.[0] ?? 0)) / 0.17) ** 2))
  }
  /** Height of the roof and windows. */
  over = (x: number, z: number) => {
    const { height, base, edge } = this.roof!, foot = this.top(base(z), z) - 0.03, rim = mix(foot, height(z), 0.84), u = Math.min(1, Math.abs(x) / edge(z))
    return rim + (height(z) - rim) * (1 - u ** 3) ** (1 / 3)
  }

  /** Joins rings of points into a surface, on both sides of the car. Each ring goes from the middle underneath, out and up to the middle on top. */
  private skin(rings: V[][], pick: Pick) {
    const lots = new Map<Batch, Map<Colour, number[]>>()
    const lot = ([b, c]: [Batch, Colour]) => { let m = lots.get(b); if (!m) lots.set(b, m = new Map()); let p = m.get(c); if (!p) m.set(c, p = []); return p }
    for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < rings[k].length - 1; j++) {
      const a = rings[k][j], b = rings[k][j + 1], c = rings[k + 1][j + 1], d = rings[k + 1][j], p = lot(pick(k, j))
      for (const [q, r, s] of [[a, b, c], [a, c, d]]) { p.push(...q, ...r, ...s); p.push(-q[0], q[1], q[2], -s[0], s[1], s[2], -r[0], r[1], r[2]) }
    }
    for (const [b, m] of lots) for (const [c, p] of m) b.add(solid(p), c)
  }
  body(l: Lines) {
    this.lines = l; this.axles = l.axles ?? AXLES; this.track = l.track ?? this.track; this.end = l.z[0]; [this.waist, this.low, this.shoulder, this.deck] = [l.waist, l.low, l.shoulder, l.deck].map(line); this.wing = line(l.wing?.[1] ?? 0)
    const [z0, z1] = l.z, across = [0.985, 0.95, 0.89, 0.8, 0.7, 0.62, 0.62, 0.45, 0.25, 0], FIRST = 10 + 6
    // Slices are closer round the arches. There are two in the same place where an arch or the cockpit starts, one each side of the step.
    const cuts: { z: number; arch: number; pit: boolean }[] = [], inPit = (z: number) => z > l.pit[0] && z < l.pit[1]
    for (const a of this.axles) for (const t of steps(0, Math.PI, 14)) cuts.push({ z: a - Math.cos(t) * ARCH, arch: a, pit: false })
    for (const a of this.axles) for (const s of [-1, 1]) cuts.push({ z: a + s * (ARCH + 1e-5), arch: NaN, pit: false })
    l.pit.forEach((z, i) => { for (const s of [-1, 1]) cuts.push({ z: z + s * 1e-5, arch: NaN, pit: i ? s < 0 : s > 0 }) })
    for (const z of steps(z0, z1, 40)) if (cuts.every(c => Math.abs(c.z - z) > 0.025)) cuts.push({ z, arch: this.axles.find(a => Math.abs(a - z) < ARCH) ?? NaN, pit: inPit(z) })
    cuts.sort((a, b) => a.z - b.z)
    const slice = ({ z, arch, pit }: typeof cuts[number]): V[] => {
      const lo = this.low(z), hi = this.shoulder(z), e = Number.isNaN(arch) ? lo : Math.max(lo, WHEEL + Math.sqrt(Math.max(0, ARCH ** 2 - (z - arch) ** 2))), out = this.side(hi, z)
      return [[0, lo, z], [WELL, lo, z], [WELL, e > lo ? Math.min(e, this.top(WELL, z) - 0.03) : e, z], ...steps(e, hi, 6).map((y): V => [this.side(y, z), y, z]), ...across.map((u, i): V => [u * out, pit && i > 5 ? 0.5 : this.top(u * out, z), z])]
    }
    const rings = cuts.map(slice), ends = (at: number, way: number) => steps(0, Math.PI / 2, 5).slice(1).map(t => { // the nose and tail are rounded off
      const r = 0.1, cy = (this.low(at) + this.deck(at)) / 2, pull = r * (1 - Math.cos(t)), w = this.waist(at), h = (this.deck(at) - this.low(at)) / 2
      return slice({ z: at, arch: NaN, pit: false }).map(([x, y]): V => [x * (1 - pull / w), cy + (y - cy) * (1 - pull / h), at + way * r * Math.sin(t)])
    })
    const back = ends(z0, -1).reverse(), front = ends(z1, 1), flat = (r: V[]): V[] => r.map(([, , z]) => [0, (this.low(z) + this.deck(z)) / 2, z])
    const all = [flat(back[0]), ...back, ...rings, ...front, flat(front[front.length - 1])], skip = back.length + 1
    this.skin(all, (k, j) => j < 3 && k > back.length && k < all.length - front.length - 1 ? [this.trim, BLACK] : j >= FIRST - 1 && (cuts[k - skip]?.pit || cuts[k + 1 - skip]?.pit) ? [this.trim, 0x33343c] : [this.paint, BODY])
    for (const a of this.axles) this.onSide(steps(0.08, Math.PI - 0.08, 18).map(t => [a - Math.cos(t) * (ARCH + 0.02), WHEEL + Math.sin(t) * (ARCH + 0.02)]), 0.04, this.paint, shade(BODY, 0.72), 0.01)
    return this
  }
  cabin(t: Top) {
    const height = line(t.height), base = line(t.base), edge = line(t.edge), within = (r: [number, number] | undefined, z: number) => !!r && z > r[0] && z < r[1]
    this.roof = { height, base, edge }
    const marks = [...t.z, ...t.screen, ...(t.rear ?? []), ...t.sides.flat()], cuts = [...marks, ...steps(...t.z, 30).filter(z => marks.every(m => Math.abs(m - z) > 0.03))].sort((a, b) => a - b)
    const rings = cuts.map(z => {
      const foot = this.top(base(z), z) - 0.03, rim = this.over(edge(z), z)
      return [...[0, 0.1, 0.3, 0.6, 0.88, 1].map((v): V => [mix(base(z), edge(z), v) + 0.025 * Math.sin(v * Math.PI), mix(foot, rim, v), z]), ...[0.985, 0.95, 0.88, 0.74, 0.6, 0.45, 0.3, 0].map((u): V => [u * edge(z), this.over(u * edge(z), z), z])]
    })
    this.skin(rings, (k, j) => {
      const z = (cuts[k] + cuts[k + 1]) / 2
      return j > 0 && j < 4 && t.sides.some(s => within(s, z)) || j > 7 && (within(t.screen, z) || within(t.rear, z)) ? [this.glass, SMOKE] : t.cap !== undefined && j > 4 ? [this.shine, t.cap] : [this.paint, BODY]
    })
    // Black rubber round the windscreen, and two wipers.
    const [a, b] = t.screen, up = (x: number, z: number, lift = 0.02): V => [x, this.over(x, z) + lift, z]
    pair(s => this.rod(up(s * 0.22 + 0.2, b - 0.04), up(s * 0.22 - 0.2, mix(a, b, 0.74)), 0.011, this.trim, BLACK))
    return this
  }

  /** A strip of paint or a gap between panels that follows the bodywork, through [z, y] on both sides. */
  onSide(path: [number, number][], wide: number, b = this.trim, colour: Colour = BLACK, lift = 0.009) {
    this.strip(path, wide, (z, y, s) => [s * (this.side(y, z) + lift), y, z], b, colour); return this
  }
  /** The same on top, through [x, z]. `both` repeats it on the other side. */
  onTop(path: [number, number][], wide: number, b = this.trim, colour: Colour = BLACK, both = true, height = this.top) {
    const lift = b === this.shine ? 0.007 : 0.011 // gaps between panels go over stripes
    this.strip(path, wide, (x, z, s) => [s * x, height(x, z) + lift, z], b, colour, both); return this
  }
  private strip(path: [number, number][], wide: number, at: (u: number, v: number, side: number) => V, b: Batch, colour: Colour, both = true) {
    const fine = path.flatMap(([u, v], i) => { if (!i) return [[u, v]]; const [a, c] = path[i - 1], n = Math.ceil(Math.hypot(u - a, v - c) / 0.07); return steps(0, 1, n).slice(1).map(t => [mix(a, u, t), mix(c, v, t)]) })
    const across = Math.max(1, Math.ceil(wide / 0.08))
    for (const s of both ? [-1, 1] : [1]) {
      const rows = fine.map(([u, v], i) => { const [a, c] = fine[Math.max(0, i - 1)], [e, f] = fine[Math.min(fine.length - 1, i + 1)], l = Math.hypot(e - a, f - c) || 1; return steps(-wide / 2, wide / 2, across).map(o => at(u - (f - c) / l * o, v + (e - a) / l * o, s)) })
      b.add(sheet(rows), colour)
    }
  }
  /** White circles for the number: one lying on top, read from behind, and one on each door. */
  number(top: [z: number, r: number, on: 'roof' | 'body'], door: [z: number, y: number, r: number]) {
    const { p, uv } = this.badges, n = 8, [tz, tr, on] = top, [dz, dy, dr] = door, up = on === 'roof' ? this.over : this.top
    const patch = (at: (u: number, v: number) => V) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { p.push(...at(a / n * 2 - 1, b / n * 2 - 1)); uv.push(a / n, b / n) } }
    patch((u, v) => [-u * tr, up(u * tr, tz + v * tr) + 0.018, tz + v * tr])
    pair(s => patch((u, v) => [s * (this.side(dy + v * dr, dz - s * u * dr) + 0.014), dy + v * dr, dz - s * u * dr]))
    return this
  }

  /** A box with soft edges. Its `y` is the middle, unlike Batch's boxes. */
  soft(b: Batch, colour: Colour, w: number, h: number, d: number, place: Place = {}, r = Math.min(w, h, d) * 0.32) { b.add(new RoundedBoxGeometry(w, h, d, 2, r), colour, place); return this }
  ring(b: Batch, colour: Colour, r: number, thick: number, place: Place = {}) { b.add(new TorusGeometry(r, thick, 8, 22), colour, place); return this }
  ball(b: Batch, colour: Colour, r: number, place: Place = {}) { b.add(new SphereGeometry(r, 18, 12), colour, place); return this }
  rod(a: V, b: V, r: number, to = this.shine, colour: Colour = CHROME) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], flat = Math.hypot(x, z)
    to.add(new CylinderGeometry(r, r, Math.hypot(flat, y), 8).translate(0, Math.hypot(flat, y) / 2, 0), colour, { x: a[0], y: a[1], z: a[2], ry: Math.atan2(x, z), rx: Math.atan2(flat, y) }); return this
  }
  /** A round lamp in a chrome ring, facing forwards or (`way` -1) backwards. */
  lamp(b: Batch, x: number, y: number, z: number, r: number, way = 1, rx = 0) {
    pair(s => { b.add(new SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1), 0xffffff, { x: s * x, y, z, rx: way * Math.PI / 2 + rx }); this.ring(this.shine, CHROME, r, r * 0.13, { x: s * x, y, z, rx }) }); return this
  }
  /** Two seats, a dashboard, somebody in a yellow helmet on the right-hand side, and somebody with a map next to them. */
  crew(z: number, dash: number, seat: Colour = LEATHER) {
    pair(s => this.soft(this.trim, seat, 0.46, 0.14, 0.5, { x: s * 0.32, y: 0.57, z: z + 0.12 }).soft(this.trim, seat, 0.46, 0.56, 0.14, { x: s * 0.32, y: 0.82, z: z - 0.14, rx: -0.16 }))
    this.soft(this.trim, DARK, 1.16, 0.2, 0.22, { y: 0.88, z: dash })
    this.soft(this.trim, 0x3f7f6e, 0.38, 0.44, 0.24, { x: -0.32, y: 0.8, z: z + 0.03, rx: -0.1 }).ball(this.shine, YELLOW, 0.185, { x: -0.32, y: 1.12, z: z + 0.04 })
    this.trim.add(new SphereGeometry(0.19, 14, 6, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.38, Math.PI * 0.22), BLACK, { x: -0.32, y: 1.12, z: z + 0.04, ry: 0 })
    this.soft(this.trim, 0x8a4b52, 0.38, 0.44, 0.24, { x: 0.32, y: 0.8, z: z + 0.03, rx: -0.1 }).ball(this.shine, CREAM, 0.185, { x: 0.32, y: 1.12, z: z + 0.04 })
    this.trim.add(new SphereGeometry(0.19, 14, 6, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.38, Math.PI * 0.22), BLACK, { x: 0.32, y: 1.12, z: z + 0.04, ry: 0 })
    this.soft(this.trim, CREAM, 0.3, 0.02, 0.24, { x: 0.32, y: 0.92, z: z + 0.36, rx: 0.5 }, 0.008)
    const wheel = dash - 0.2
    this.ring(this.trim, BLACK, 0.16, 0.022, { x: -0.32, y: 0.9, z: wheel, rx: 0.35 })
    pair(s => this.rod([-0.32 + s * 0.2, 0.93, z + 0.06], [-0.32 + s * 0.15, 0.9, wheel], 0.05, this.trim, 0x3f7f6e))
    return this
  }
  /** Gaps round the doors, and handles. */
  doors(back: number, front: number, foot = 0.36, handle: Colour = CHROME) {
    const top = (z: number) => this.shoulder(z) - 0.01, r = 0.08
    this.onSide([[back, top(back)], [back + 0.02, foot + r], [back + 0.02 + r, foot], [front - r, foot], [front, foot + r], [front, top(front)]], 0.02)
    pair(s => this.soft(this.shine, handle, 0.035, 0.035, 0.17, { x: s * (this.side(top(back) - 0.09, back + 0.13) + 0.015), y: top(back) - 0.09, z: back + 0.13 }))
    return this
  }
  mirrors(z: number, y: number, colour: Colour | null = null) {
    pair(s => { const x = this.side(this.shoulder(z), z); this.rod([s * (x - 0.05), y - 0.1, z], [s * (x + 0.07), y, z], 0.016, this.trim, BLACK).soft(colour === null ? this.paint : this.shine, colour ?? BODY, 0.17, 0.11, 0.1, { x: s * (x + 0.12), y, z }).soft(this.shine, 0x9db4be, 0.13, 0.08, 0.02, { x: s * (x + 0.12), y, z: z - 0.045 }) })
    return this
  }
  /** An air scoop on the roof, and an aerial behind it. */
  vent(z: number, y: number) {
    return this.soft(this.paint, BODY, 0.4, 0.1, 0.36, { y: y + 0.04, z, rx: 0.04 }, 0.035).soft(this.trim, BLACK, 0.32, 0.055, 0.03, { y: y + 0.045, z: z + 0.175 }, 0.01).rod([0.4, y - 0.04, z - 0.2], [0.44, y + 0.66, z - 0.52], 0.009, this.trim, BLACK)
  }
  /** Extra lamps across the front, in a box on the bonnet or `bare` on a bar. */
  pod(z: number, y: number, xs: number[], r: number, bare = false) {
    const wide = xs[xs.length - 1] + r + 0.05, mid = y + r * 0.7
    if (bare) this.rod([-wide, mid, z - 0.04], [wide, mid, z - 0.04], 0.022)
    else this.soft(this.paint, BODY, wide * 2, r * 2 + 0.08, 0.2, { y: mid, z: z - 0.02 }, 0.06).soft(this.trim, BLACK, wide * 2 - 0.06, r * 2 + 0.02, 0.03, { y: mid, z: z + 0.075 }, 0.012)
    for (const x of xs) { this.lamp(this.head, x, mid, z + (bare ? 0.02 : 0.095), r); if (bare) pair(s => this.ball(this.shine, CHROME, r * 0.94, { x: s * x, y: mid, z: z + 0.015, sz: 0.6 })) }
    return this
  }
  /** Mud flaps, for all the good they do. */
  flaps(colour: Colour) { for (const a of this.axles) pair(s => this.soft(this.trim, colour, 0.32, 0.3, 0.03, { x: s * (this.track + 0.02), y: 0.24, z: a - ARCH - 0.03, rx: 0.12 }, 0.012)); return this }
  plates(front: V, back: V) { return this.soft(this.trim, 0xffffff, 0.5, 0.12, 0.025, { x: front[0], y: front[1], z: front[2] }, 0.01).soft(this.trim, YELLOW, 0.5, 0.12, 0.025, { x: back[0], y: back[1], z: back[2] }, 0.01) }
  pipes(x: number, y: number, z: number, r = 0.055) { pair(s => { this.shine.add(new CylinderGeometry(r, r, 0.26, 14, 1, true), CHROME, { x: s * x, y, z, rx: Math.PI / 2 }); this.trim.add(new CylinderGeometry(r * 0.86, r * 0.86, 0.02, 14), BLACK, { x: s * x, y, z: z - 0.1, rx: Math.PI / 2 }) }); return this }
}
const solid = (p: number[]) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); return g }
/** Rows of points as a surface that faces away from the middle of the car. */
function sheet(rows: V[][]) {
  const p: number[] = []
  const tri = (a: V, b: V, c: V) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    p.push(...a, ...((u[1] * v[2] - u[2] * v[1]) * a[0] + (u[2] * v[0] - u[0] * v[2]) * (a[1] - 0.3) > 0 ? [...b, ...c] : [...c, ...b]))
  }
  for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < rows[k].length - 1; j++) { tri(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1]); tri(rows[k][j], rows[k + 1][j + 1], rows[k + 1][j]) }
  return solid(p)
}

const BODIES: Record<Model, (k: Kit) => void> = {
  /** A family saloon that somebody has given a wing, a scoop, and ideas. */
  wellington(k) {
    k.body({
      z: [-2.16, 2.1], square: 4, lean: 0.09, flare: 0.07, pit: [-0.86, 0.5],
      waist: [[-2.16, 0.78], [-1.8, 0.92], [-1.3, 0.96], [0, 0.93], [1.4, 0.95], [1.85, 0.88], [2.1, 0.72]], low: [[-2.16, 0.42], [-1.88, 0.3], [-1, 0.25], [1, 0.25], [1.88, 0.28], [2.1, 0.36]],
      shoulder: [[-2.16, 0.86], [-1.7, 0.94], [-0.8, 0.92], [0.7, 0.88], [1.4, 0.88], [1.85, 0.8], [2.1, 0.68]], deck: [[-2.16, 0.96], [-1.6, 1.03], [-0.8, 1.02], [0.6, 0.99], [1.2, 0.95], [1.8, 0.86], [2.1, 0.74]],
    }).cabin({ z: [-1.6, 1.04], height: [[-1.6, 0.99], [-0.86, 1.41], [-0.3, 1.48], [0.16, 1.45], [1.04, 0.94]], base: [[-1.6, 0.66], [-0.9, 0.78], [0.3, 0.79], [1.04, 0.72]], edge: [[-1.6, 0.56], [-0.8, 0.58], [0.1, 0.6], [1.04, 0.64]], rear: [-1.5, -0.92], screen: [0.2, 0.96], sides: [[-1.16, -0.86], [-0.76, -0.1], [-0.02, 0.62]] })
    k.crew(-0.36, 0.42, 0x2f3038).doors(-0.42, 0.66, 0.36, BLACK).mirrors(0.62, 1.1)
    k.onSide([[-0.98, 0.9], [-0.98, 0.5], [-0.86, 0.4], [-0.52, 0.38], [-0.44, 0.46]], 0.018) // the back doors
    // A big yellow splash down each side, and over the bonnet.
    k.onSide([[-2.05, 0.74], [-1, 0.72], [-0.1, 0.6], [0.92, 0.56]], 0.15, k.shine, YELLOW).onSide([[-1.98, 0.6], [-0.9, 0.56], [0.92, 0.42]], 0.05, k.shine, CREAM)
    k.onTop([[0.7, 1.02], [0.52, 1.5], [0.42, 2.04]], 0.13, k.shine, YELLOW).onTop([[0.66, -0.98], [0.62, -2.08]], 0.13, k.shine, YELLOW)
    k.onTop([[0.74, 1.06], [0.68, 1.6], [0.58, 1.98], [0, 2.02]], 0.016).onTop([[0.68, -1.62], [0.66, -2.04]], 0.016)
    k.soft(k.paint, BODY, 0.66, 0.15, 0.56, { y: 1.0, z: 1.3, rx: 0.1 }, 0.05).soft(k.trim, BLACK, 0.54, 0.075, 0.03, { y: 1.0, z: 1.58, rx: 0.1 }, 0.012) // the bonnet scoop
    pair(s => { for (const z of [1.1, 1.72]) k.soft(k.trim, BLACK, 0.2, 0.02, 0.14, { x: s * 0.5, y: k.top(0.5, z) + 0.006, z, rx: 0.12 }, 0.008) })
    pair(s => k.soft(k.paint, BODY, 0.07, 0.4, 0.3, { x: s * 0.72, y: 1.2, z: -1.98, rx: -0.22 }, 0.025).soft(k.paint, BODY, 0.04, 0.24, 0.52, { x: s * 0.97, y: 1.4, z: -2.06 }, 0.018))
    k.soft(k.paint, BODY, 1.94, 0.06, 0.44, { y: 1.42, z: -2.06, rx: -0.12 }, 0.026).soft(k.trim, BLACK, 1.5, 0.045, 0.2, { y: 1.22, z: -2.04, rx: -0.1 }, 0.02) // the wing
    k.vent(-0.5, 1.46).pod(1.92, 0.76, [0.17, 0.5], 0.125).flaps(RED)
    pair(s => k.soft(k.head, 0xffffff, 0.34, 0.15, 0.08, { x: s * 0.54, y: 0.7, z: 2.19, ry: s * 0.2 }, 0.03).soft(k.trim, 0xff9d2e, 0.1, 0.12, 0.08, { x: s * 0.76, y: 0.7, z: 2.09, ry: s * 0.75 }, 0.025).soft(k.tail, 0xffffff, 0.4, 0.15, 0.06, { x: s * 0.5, y: 0.78, z: -2.26, ry: s * -0.08 }, 0.03))
    k.soft(k.trim, BLACK, 1.2, 0.22, 0.08, { y: 0.44, z: 2.16 }, 0.03).soft(k.trim, BLACK, 1.5, 0.05, 0.24, { y: 0.3, z: 2.12 }, 0.02).soft(k.trim, BLACK, 1.4, 0.2, 0.1, { y: 0.42, z: -2.18 }, 0.03)
    k.soft(k.trim, BLACK, 0.5, 0.09, 0.04, { y: 0.72, z: 2.19 }, 0.02).plates([0, 0.52, 2.215], [0, 0.6, -2.26]).pipes(0.46, 0.32, -2.18, 0.075).number([-0.02, 0.3, 'roof'], [0.12, 0.66, 0.24])
  },
  /** Small, round, and older than everybody driving it. */
  crumpet(k) {
    k.body({
      z: [-1.8, 1.8], square: 2.6, lean: 0.07, flare: 0.05, pit: [-0.8, 0.44], axles: [-1.2, 1.2], track: 0.8,
      waist: [[-1.8, 0.62], [-1.5, 0.82], [-1.1, 0.88], [0, 0.87], [1.1, 0.88], [1.5, 0.82], [1.8, 0.62]], low: [[-1.8, 0.42], [-1.6, 0.31], [-0.9, 0.26], [0.9, 0.26], [1.6, 0.31], [1.8, 0.4]],
      shoulder: [[-1.8, 0.8], [-1.3, 0.94], [0, 0.93], [0.8, 0.9], [1.3, 0.88], [1.6, 0.8], [1.8, 0.68]], deck: [[-1.8, 0.92], [-1.3, 1.04], [0.4, 1.03], [1, 1.0], [1.45, 0.93], [1.8, 0.8]],
      wing: [0.58, [[0.6, 0], [1.1, 0.04], [1.6, 0.05], [1.8, 0]]],
    }).cabin({ z: [-1.62, 0.8], cap: 0xffffff, height: [[-1.62, 1.02], [-1.42, 1.4], [-0.8, 1.56], [-0.2, 1.57], [0.22, 1.5], [0.8, 0.98]], base: [[-1.62, 0.64], [-0.9, 0.74], [0.2, 0.75], [0.8, 0.68]], edge: [[-1.62, 0.55], [-0.9, 0.6], [0, 0.61], [0.8, 0.6]], rear: [-1.6, -1.4], screen: [0.26, 0.74], sides: [[-1.22, -0.52], [-0.42, 0.42]] })
    k.crew(-0.34, 0.34, 0xa3643c).doors(-0.46, 0.52, 0.36).mirrors(0.86, 1.06, CHROME)
    for (const x of [0.24]) k.onTop([[x, 0.86], [x, 1.76]], 0.16, k.shine, CREAM)
    k.onTop([[0.52, 0.86], [0.5, 1.3], [0.4, 1.62], [0, 1.68]], 0.016)
    k.onTop([[0.36, 0.9], [0.36, 1.56]], 0.045, k.trim, LEATHER) // bonnet straps
    pair(s => k.soft(k.shine, CHROME, 0.08, 0.02, 0.07, { x: s * 0.36, y: k.top(0.36, 1.3) + 0.02, z: 1.3, rx: 0.2 }))
    k.onSide([[-0.72, 0.32], [0.72, 0.32]], 0.04, k.shine, CHROME).onSide([[-1.72, 0.86], [-0.6, 0.9], [0.9, 0.88]], 0.022, k.shine, CHROME)
    for (const a of [-1.2, 1.2]) k.onSide(steps(0.02, Math.PI - 0.02, 18).map(t => [a - Math.cos(t) * (ARCH + 0.04), WHEEL + Math.sin(t) * (ARCH + 0.04)]), 0.11, k.trim, BLACK, 0.03) // rubber round the arches
    pair(s => k.ball(k.paint, BODY, 0.18, { x: s * 0.6, y: 0.8, z: 1.6, sz: 1.2 })); k.lamp(k.head, 0.6, 0.8, 1.79, 0.15)
    // A grille like a smile, with a row of lamps across it.
    k.soft(k.trim, BLACK, 0.74, 0.24, 0.06, { y: 0.66, z: 1.88 }, 0.03).ring(k.shine, CHROME, 0.2, 0.026, { y: 0.66, z: 1.9, sx: 2, sy: 0.68 })
    for (const y of [0.6, 0.66, 0.72]) k.soft(k.shine, CHROME, 0.66, 0.016, 0.03, { y, z: 1.905 }, 0.006)
    k.soft(k.shine, CHROME, 1.36, 0.08, 0.09, { y: 0.44, z: 1.92 }).soft(k.shine, CHROME, 1.36, 0.08, 0.09, { y: 0.5, z: -1.92 }); pair(s => k.soft(k.shine, CHROME, 0.06, 0.22, 0.1, { x: s * 0.42, y: 0.48, z: 1.96 }).soft(k.shine, CHROME, 0.06, 0.2, 0.1, { x: s * 0.42, y: 0.54, z: -1.96 }))
    k.pod(1.98, 0.6, [0.14, 0.42], 0.13, true).flaps(DARK).lamp(k.tail, 0.46, 0.76, -1.9, 0.08, -1).lamp(k.tail, 0.46, 0.61, -1.91, 0.05, -1)
    // Spare wheels on a rack on the roof, because they've been here before.
    pair(s => k.rod([s * 0.42, 1.52, -1.1], [s * 0.42, 1.66, -1.1], 0.018).rod([s * 0.42, 1.52, -0.3], [s * 0.42, 1.66, -0.3], 0.018).rod([s * 0.42, 1.66, -1.2], [s * 0.42, 1.66, -0.2], 0.018)); for (const z of [-1.1, -0.84, -0.58, -0.32]) k.rod([-0.42, 1.66, z], [0.42, 1.66, z], 0.016)
    k.trim.cylinder(0x1d1e23, 0.36, 0.2, { x: 0, y: 1.68, z: -0.72 }, 24); k.shine.cylinder(CREAM, 0.21, 0.02, { x: 0, y: 1.88, z: -0.72 }, 20); k.trim.cylinder(BLACK, 0.08, 0.03, { x: 0, y: 1.885, z: -0.72 }, 12)
    k.onSide([[-0.1, 1.0], [-0.1, 0.96]], 0.02).plates([0, 0.32, 1.92], [0, 0.66, -1.93]).pipes(0.3, 0.32, -1.86, 0.045).number([1.22, 0.24, 'body'], [0.06, 0.64, 0.24])
  },
  /** A coupé drawn entirely with a ruler. */
  gunther(k) {
    k.body({
      z: [-2.14, 2.2], square: 9, lean: 0.07, pit: [-0.84, 0.52],
      waist: [[-2.14, 0.86], [-1.7, 0.93], [0, 0.92], [1.6, 0.92], [2.2, 0.85]], low: [[-2.14, 0.4], [-1.9, 0.28], [-1, 0.24], [1, 0.24], [1.95, 0.26], [2.2, 0.34]],
      shoulder: [[-2.14, 0.94], [-1.4, 0.96], [0.6, 0.9], [1.4, 0.87], [2.2, 0.78]], deck: [[-2.14, 1.0], [-1.4, 1.02], [0.6, 0.97], [1.4, 0.92], [2.2, 0.82]],
    }).cabin({ z: [-1.72, 1.02], height: [[-1.72, 1.0], [-1.02, 1.4], [-0.86, 1.45], [0.1, 1.45], [0.24, 1.42], [1.02, 0.94]], base: [[-1.72, 0.7], [-0.9, 0.79], [0.3, 0.79], [1.02, 0.74]], edge: [[-1.72, 0.64], [-0.9, 0.62], [0.2, 0.62], [1.02, 0.68]], rear: [-1.62, -1.04], screen: [0.28, 0.96], sides: [[-1.26, -0.74], [-0.64, 0.64]] })
    k.crew(-0.34, 0.44, 0x4a3a30).doors(-0.64, 0.66, 0.34, BLACK).mirrors(0.62, 1.1)
    // Arches with corners.
    for (const a of AXLES) pair(s => {
      const x = k.side(0.8, a) + 0.03
      k.soft(k.paint, BODY, 0.2, 0.13, 0.78, { x: s * x, y: 0.92, z: a }, 0.03)
      for (const w of [-1, 1]) k.soft(k.paint, BODY, 0.2, 0.13, 0.5, { x: s * x, y: 0.72, z: a + w * 0.52, rx: w * 0.92 }, 0.03).soft(k.trim, BLACK, 0.12, 0.2, 0.08, { x: s * (x + 0.01), y: 0.42, z: a + w * 0.64 }, 0.02)
    })
    // Three stripes that go all the way round.
    for (const [y, c] of [[0.64, RED], [0.575, 0xf08a2c], [0.51, 0x5a3a2c]] as const) k.onSide([[-0.8, y], [0.82, y]], 0.052, k.shine, c)
    for (const [x, c] of [[0.52, RED], [0.44, 0xf08a2c], [0.36, 0x5a3a2c]] as const) k.onTop([[x, 1.04], [x, 2.16]], 0.062, k.shine, c).onTop([[x, -2.1], [x, -1.74]], 0.062, k.shine, c)
    k.onTop([[0.78, 1.06], [0.76, 2.08], [0, 2.1]], 0.016).onTop([[0.74, -1.76], [0.74, -2.06], [0, -2.08]], 0.016)
    for (let i = 0; i < 5; i++) k.onTop([[0.1, 1.24 + i * 0.09], [0.26, 1.24 + i * 0.09]], 0.04)
    k.soft(k.trim, BLACK, 1.52, 0.2, 0.05, { y: 0.66, z: 2.28 }, 0.02) // one long grille, with everything square in it
    pair(s => { for (const x of [0.4, 0.62]) k.soft(k.head, 0xffffff, 0.19, 0.14, 0.05, { x: s * x, y: 0.66, z: 2.3 }, 0.02).soft(k.trim, BLACK, 0.012, 0.14, 0.06, { x: s * x, y: 0.66, z: 2.305 }, 0.004); k.soft(k.trim, 0xff9d2e, 0.09, 0.14, 0.05, { x: s * 0.78, y: 0.66, z: 2.28 }, 0.015) })
    for (const x of [-0.18, -0.06, 0.06, 0.18]) k.ring(k.shine, CHROME, 0.032, 0.008, { x, y: 0.66, z: 2.315 })
    k.soft(k.trim, BLACK, 1.72, 0.18, 0.14, { y: 0.46, z: 2.24 }, 0.03).soft(k.trim, BLACK, 1.6, 0.05, 0.3, { y: 0.28, z: 2.2 }, 0.02).soft(k.trim, BLACK, 1.74, 0.18, 0.14, { y: 0.48, z: -2.18 }, 0.03)
    pair(s => { k.soft(k.trim, BLACK, 0.34, 0.12, 0.03, { x: s * 0.42, y: 0.46, z: 2.315 }, 0.02); k.soft(k.head, 0xffffff, 0.26, 0.08, 0.03, { x: s * 0.42, y: 0.46, z: 2.328 }, 0.015); k.soft(k.tail, 0xffffff, 0.46, 0.17, 0.05, { x: s * 0.54, y: 0.78, z: -2.22 }, 0.015); for (const x of [0.42, 0.58, 0.7]) k.soft(k.trim, BLACK, 0.015, 0.17, 0.06, { x: s * x, y: 0.78, z: -2.225 }, 0.005) })
    k.soft(k.trim, BLACK, 1.44, 0.07, 0.3, { y: 1.09, z: -2.05, rx: 0.12 }, 0.03); pair(s => k.soft(k.trim, BLACK, 0.1, 0.12, 0.24, { x: s * 0.66, y: 1.05, z: -2.02 }, 0.03))
    k.vent(-0.62, 1.45).pod(2.0, 0.88, [0.16, 0.48], 0.13).flaps(DARK).plates([0, 0.54, 2.32], [0, 0.6, -2.26]).pipes(0.5, 0.32, -2.2, 0.06).number([-0.18, 0.31, 'roof'], [0, 0.6, 0.27])
  },
  /** A small hatchback with the engine where the shopping goes. */
  bramble(k) {
    k.body({
      z: [-1.96, 1.98], square: 4.5, lean: 0.11, flare: 0.15, pit: [-0.72, 0.6], axles: [-1.32, 1.34], track: 0.92,
      waist: [[-1.96, 0.8], [-1.6, 0.92], [-1.2, 0.95], [0, 0.88], [1.2, 0.9], [1.7, 0.86], [1.98, 0.74]], low: [[-1.96, 0.42], [-1.75, 0.3], [-1, 0.25], [1, 0.25], [1.75, 0.27], [1.98, 0.36]],
      shoulder: [[-1.96, 0.92], [-1.3, 0.98], [0, 0.9], [0.9, 0.88], [1.4, 0.86], [1.98, 0.7]], deck: [[-1.96, 1.0], [-1.3, 1.05], [0.6, 1.0], [1.1, 0.95], [1.6, 0.85], [1.98, 0.74]],
      wing: [0.7, [[0.8, 0], [1.34, 0.06], [1.7, 0.03], [1.9, 0]]],
    }).cabin({ z: [-1.76, 1.12], height: [[-1.76, 1.04], [-1.42, 1.42], [-0.8, 1.52], [0, 1.52], [0.24, 1.48], [1.12, 0.92]], base: [[-1.76, 0.68], [-1, 0.76], [0.3, 0.77], [1.12, 0.7]], edge: [[-1.76, 0.6], [-0.9, 0.6], [0.2, 0.61], [1.12, 0.66]], rear: [-1.72, -1.4], screen: [0.28, 1.04], sides: [[-0.62, 0.68]] })
    k.crew(-0.24, 0.52, 0x2f3038).doors(-0.6, 0.74, 0.36, BLACK).mirrors(0.7, 1.08)
    // Cream on the slant, from the front wheels up to the tail.
    k.onSide([[0.74, 0.44], [-0.72, 0.76]], 0.17, k.shine, CREAM).onSide([[0.42, 0.34], [-0.76, 0.58]], 0.06, k.shine, YELLOW)
    k.onTop([[0, 1.16], [0, 1.94]], 0.44, k.shine, CREAM, false).onTop([[0.29, 1.16], [0.29, 1.92]], 0.05, k.shine, YELLOW)
    k.onTop([[0.72, 1.2], [0.64, 1.7], [0.5, 1.88], [0, 1.9]], 0.016)
    pair(s => {
      const x = k.side(0.86, -0.92)
      k.soft(k.paint, BODY, 0.24, 0.36, 0.5, { x: s * (x + 0.02), y: 0.98, z: -0.96, ry: s * -0.16 }, 0.08).soft(k.trim, BLACK, 0.17, 0.27, 0.03, { x: s * (x + 0.045), y: 0.99, z: -0.7, ry: s * -0.16 }, 0.012) // air for the engine
      for (let i = 0; i < 4; i++) k.soft(k.trim, BLACK, 0.02, 0.035, 0.34, { x: s * (k.side(0.7, -1.72) + 0.01), y: 0.64 + i * 0.07, z: -1.72 }, 0.008)
      k.soft(k.trim, BLACK, 0.06, 0.3, 0.3, { x: s * 0.62, y: 1.46, z: -1.6, rx: -0.3 }, 0.02).soft(k.paint, BODY, 0.04, 0.2, 0.46, { x: s * 0.86, y: 1.6, z: -1.74 }, 0.018)
    })
    k.soft(k.paint, BODY, 1.72, 0.055, 0.42, { y: 1.62, z: -1.74, rx: -0.12 }, 0.024) // the wing
    for (let i = 0; i < 5; i++) k.soft(k.trim, BLACK, 0.86, 0.025, 0.05, { y: k.over(0, -1.32 + i * 0.09) + 0.015, z: -1.32 + i * 0.09 }, 0.01)
    k.vent(-0.56, 1.52).pod(1.82, 0.8, [0.16, 0.47], 0.13).flaps(YELLOW)
    pair(s => k.soft(k.head, 0xffffff, 0.36, 0.16, 0.08, { x: s * 0.52, y: 0.69, z: 2.07, ry: s * 0.2 }, 0.035).soft(k.trim, 0xff9d2e, 0.1, 0.12, 0.07, { x: s * 0.75, y: 0.69, z: 1.97, ry: s * 0.75 }, 0.02).soft(k.tail, 0xffffff, 0.3, 0.2, 0.05, { x: s * 0.57, y: 0.8, z: -2.06, ry: s * -0.06 }, 0.03))
    k.soft(k.trim, BLACK, 0.6, 0.07, 0.04, { y: 0.7, z: 2.06 }, 0.02).soft(k.trim, BLACK, 1.3, 0.2, 0.08, { y: 0.46, z: 2.03 }, 0.03).soft(k.trim, BLACK, 1.5, 0.05, 0.26, { y: 0.29, z: 2.0 }, 0.02).soft(k.trim, BLACK, 1.4, 0.24, 0.08, { y: 0.44, z: -2.0 }, 0.03)
    for (let i = 0; i < 3; i++) k.soft(k.trim, BLACK, 0.76, 0.035, 0.03, { y: 0.72 + i * 0.07, z: -2.055 }, 0.01)
    k.plates([0, 0.52, 2.085], [0, 0.58, -2.05]).pipes(0.16, 0.36, -2.04, 0.075).number([-0.04, 0.31, 'roof'], [0.1, 0.64, 0.24])
  },
}

/** A different wheel for each car: how many spokes, how wide each is, and its colour. */
const WHEELS: Record<Model, [spokes: number, wide: number, colour: number]> = { wellington: [6, 0.075, 0xd8a13a], crumpet: [8, 0.06, 0xf3ead6], gunther: [10, 0.04, 0xe9edf0], bramble: [4, 0.13, 0xffffff] }
function wheel([spokes, wide, colour]: typeof WHEELS[Model]) {
  const b = new Batch(), lay = { rz: Math.PI / 2 }, spin = (c: number, p: [r: number, x: number][]) => b.add(new LatheGeometry(p.map(([r, x]) => new Vector2(r, x)), 32), c, lay)
  spin(0x1d1e23, [[0.265, -0.14], [0.33, -0.158], [0.37, -0.145], [WHEEL, -0.105], [WHEEL, 0.105], [0.37, 0.145], [0.33, 0.158], [0.265, 0.14]])
  pair(s => { spin(colour, s < 0 ? [[0.235, 0.09], [0.24, 0.13], [0.262, 0.15], [0.275, 0.14]] : [[0.275, -0.14], [0.262, -0.15], [0.24, -0.13], [0.235, -0.09]]); b.cylinder(CHROME, 0.045, 0.16, { rz: s * -Math.PI / 2 }, 12) })
  b.cylinder(0x2b2c33, 0.24, 0.04, { x: 0.02, rz: Math.PI / 2 }, 28).cylinder(STEEL, 0.17, 0.09, { x: 0.045, rz: Math.PI / 2 }, 24).cylinder(colour, 0.075, 0.25, { x: 0.125, rz: Math.PI / 2 }, 16)
  for (let i = 0; i < spokes; i++) pair(s => { const a = i / spokes * Math.PI * 2; b.box(colour, 0.03, 0.245, wide, { x: s * 0.108, rx: a, rz: 0 }) })
  return toCreasedNormals(b.geometry(), 0.7)
}

interface Built { paint: BufferGeometry; trim: BufferGeometry; shine: BufferGeometry; glass: BufferGeometry; head: BufferGeometry; tail: BufferGeometry; badges: BufferGeometry; wheel: BufferGeometry; axles: number[]; track: number; end: number }
const built = new Map<Model, Built>() // each car is only made once; its colour and number are added when it's drawn
function build(id: Model) {
  let c = built.get(id)
  if (!c) {
    const k = new Kit(), smooth = (b: Batch) => toCreasedNormals(b.geometry(), 0.62)
    BODIES[id](k)
    const badges = solid(k.badges.p); badges.setAttribute('uv', new BufferAttribute(new Float32Array(k.badges.uv), 2)); badges.computeVertexNormals()
    built.set(id, c = { paint: smooth(k.paint), trim: smooth(k.trim), shine: smooth(k.shine), glass: smooth(k.glass), head: k.head.geometry(), tail: k.tail.geometry(), badges, wheel: wheel(WHEELS[id]), axles: k.axles, track: k.track, end: k.end })
  }
  return c
}
const flames = (() => { let g: BufferGeometry | undefined; return () => {
  if (!g) { const b = new Batch(); pair(s => b.cone(0xffd27a, 0.15, 1.3, { x: s * 0.42, y: 0.32, z: -2.2, rx: -Math.PI / 2 }, 9).cone(0xff7a3d, 0.21, 0.8, { x: s * 0.42, y: 0.32, z: -2.2, rx: -Math.PI / 2 }, 9)); g = b.geometry() }
  return g
} })()

/** What each surface does to the bodywork: the colour of it, how much sticks each second, and how dirty it can make a car. Water washes it off again. */
export const GRIME: Record<Surface, { colour: number; rate: number; most: number }> = {
  mud: { colour: 0x452b18, rate: 0.32, most: 1 }, earth: { colour: 0x62432a, rate: 0.04, most: 0.85 },
  gravel: { colour: 0xa58a66, rate: 0.024, most: 0.6 }, sand: { colour: 0xcdb07a, rate: 0.024, most: 0.6 },
  snow: { colour: 0xe6edf8, rate: 0.008, most: 0.3 }, ice: { colour: 0xe6edf8, rate: 0, most: 0 }, tarmac: { colour: 0x4b4c57, rate: 0, most: 0 },
  water: { colour: 0, rate: -1.1, most: 1 },
}
/** How dirty a car is after a moment on a surface, 0 to 1. More sticks when it's sideways, and nothing in the air. */
export function soil(dirt: number, on: Surface, speed: number, slide: number, dt: number) {
  const { rate, most } = GRIME[on], more = rate * Math.min(1, speed / 12) * dt
  return rate < 0 ? Math.max(0, dirt + more) : Math.max(dirt, Math.min(most, dirt + more * (1 + slide)))
}
/** Paint that gets dirty in splodges, from the sills up and most at the back. Every part of one car shares its `dirt`; `thick` is how well it covers. */
interface Dirt { level: { value: number }; colour: { value: Color } }
function dirty<T extends MeshPhongMaterial | MeshLambertMaterial>(m: T, { level, colour }: Dirt, thick: number) {
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uDirt: level, uGrime: colour, uThick: { value: thick } })
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpot; uniform float uDirt, uThick; uniform vec3 uGrime;
      float speck(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
      float lump(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
        return mix(mix(mix(speck(i), speck(i + e.yxx), f.x), mix(speck(i + e.xyx), speck(i + e.yyx), f.x), f.y), mix(mix(speck(i + e.xxy), speck(i + e.yxy), f.x), mix(speck(i + e.xyy), speck(i + e.yyy), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (uDirt > .001) {
        float splat = lump(vSpot * 5.) * .6 + lump(vSpot * 14.) * .4, reach = uDirt * 1.42 - max(0., vSpot.y - .2) * .8 - vSpot.z * .07;
        diffuseColor.rgb = mix(diffuseColor.rgb, uGrime * (.78 + .44 * splat), smoothstep(-.06, .06, reach - splat) * uThick);
      }`)
  }
  return m
}
const trim = flat(), shine = new MeshPhongMaterial({ vertexColors: true, specular: 0x9a9a9a, shininess: 70 }), glass = new MeshPhongMaterial({ vertexColors: true, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.66, depthWrite: false })
const lamps = new MeshBasicMaterial({ color: 0xfff2cf }), fire = new MeshBasicMaterial({ vertexColors: true }), lift = new Color(0xffffff), tint = new Color()
/** Cars are lifted and warmed at night, so that they still stand out. Goes for every car made after it. */
export const vehicleMood = (glow: number) => { lift.setRGB(1 + glow * 2, 1 + glow * 1.5, 1 + glow * 0.8); for (const m of [trim, shine, glass]) m.color.copy(lift) }

/** A rally car: it gets dirty, leans in corners, dips under braking, and spits flame on the boost. */
export class CarModel {
  readonly root = new Group()
  private body = new Group()
  private wheels: Group[]
  private own: Material[]
  private dirt: Dirt = { level: { value: 0 }, colour: { value: new Color() } }
  private grime = new Color()
  private tail: MeshBasicMaterial
  private flames: Mesh
  private spin = 0; private roll = 0; private dip = 0; private last = 0; private pitch = 0
  constructor(def: CarDef, colour: number, number: number) {
    const c = build(def.id), { dirt } = this, coat = dirty(new MeshPhongMaterial({ vertexColors: true, color: new Color(colour).multiply(lift), specular: 0x6a6a6a, shininess: 55 }), dirt, 0.92)
    const badge = dirty(new MeshLambertMaterial({ map: roundel(number), alphaTest: 0.5, color: lift }), dirt, 0.3), plastic = dirty(trim.clone(), dirt, 0.7), stripes = dirty(shine.clone(), dirt, 0.92) // the number stays readable
    this.tail = new MeshBasicMaterial({ color: 0x7a1d1a }); this.own = [coat, badge, plastic, stripes, this.tail]
    const add = (g: BufferGeometry, m: Mesh['material'], cast = true) => { const o = new Mesh(g, m); o.castShadow = cast; o.receiveShadow = cast; this.body.add(o); return o }
    add(c.paint, coat); add(c.trim, plastic); add(c.shine, stripes); add(c.badges, badge, false).receiveShadow = true; add(c.head, lamps, false); add(c.tail, this.tail, false); add(c.glass, glass, false)
    this.flames = add(flames(), fire, false); this.flames.visible = false; this.flames.position.z = c.end + 2.1
    this.wheels = c.axles.flatMap(z => [-1, 1].map(s => {
      const pivot = new Group(), m = new Mesh(c.wheel, plastic)
      m.castShadow = m.receiveShadow = true; pivot.add(m); pivot.position.set(s * c.track, WHEEL, z); return pivot
    }))
    this.root.add(this.body, ...this.wheels)
  }
  update(c: Car, dt: number, time: number) {
    const push = dt ? Math.max(-32, Math.min(32, (c.v - this.last) / dt)) : 0, ease = 1 - Math.exp(-9 * dt)
    this.last = c.v
    // Up and down the slopes, and nose down after a jump.
    this.pitch += ((c.air > 0.05 ? Math.max(-0.25, Math.min(0.25, -c.vy / Math.max(12, c.v))) : -Math.atan(c.slope)) - this.pitch) * (dt ? 1 - Math.exp(-14 * dt) : 1)
    this.root.position.set(c.x, c.y, c.z); this.root.rotation.set(this.pitch, c.yaw, 0, 'YXZ')
    const turn = Math.sin(c.way - c.yaw) * 1.6 + c.steer * Math.min(1, Math.abs(c.v) / 14) * 0.55
    this.roll += (turn * 0.13 + c.kerb * 0.06 - this.roll) * ease; this.dip += (-push * 0.0022 - this.dip) * ease
    const rattle = c.kerb && c.v > 3 ? Math.sin(time * 90) * 0.035 : 0
    this.body.rotation.set(-this.dip * 0.9, 0, this.roll); this.body.position.y = 0.04 + rattle + (c.kerb || c.rough ? 0.06 : 0)
    this.spin += c.v * dt / WHEEL
    if (c.air < 0.05) { // new dirt covers the old, a bit at a time
      const { level, colour } = this.dirt, before = level.value, { rate, most, colour: fresh } = GRIME[c.surface]
      level.value = soil(before, c.surface, Math.abs(c.v), c.slide, dt)
      if (rate > 0 && before < most + 0.1) this.grime.lerp(tint.set(fresh), before < 0.02 ? 1 : Math.min(1, rate * 2.5 * dt / before))
      colour.value.copy(this.grime).multiply(lift)
    }
    this.wheels.forEach((w, i) => { w.rotation.y = i > 1 ? -c.steer * 0.32 : 0; w.children[0].rotation.x = this.spin })
    this.tail.color.set(c.v < -0.2 ? 0xffffff : c.braking ? 0xff4a3a : 0x7a1d1a)
    this.flames.visible = c.boosting; if (c.boosting) { this.flames.scale.set(1, 1, 1 + 0.06 * Math.sin(time * 70)) }
  }
  dispose() { for (const m of this.own) m.dispose() } // the shapes are shared, and stay
}
