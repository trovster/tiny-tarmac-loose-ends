import { Color, ConeGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three'
import { glow } from '../game/Effects'
import { grid } from '../game/Race'
import { BANK, plot, racingLine } from '../game/Track'
import type { Track } from '../game/Track'
import type { Look, Surface } from '../game/Tracks'
import { redTruck } from '../models'
import { Batch, flat, Grid, seeded, shade } from '../Shapes'
import type { Colour, Point } from '../Shapes'
import { casino, land, LAND, PROPS, scatter } from './Country'
import { blot, dispose, inside, words } from './Kit'
import type { Kit, Pick, Truck } from './Kit'
import { blocks, palm, street, tree } from './Town'
import { DEEP, edging, Glints, MIDDLE, SHALLOW } from './Water'

const YELLOW = 0xffbe3d, INK = 0x24262c, AMBER = 0xf0b46c, GREEN = 0x1f5a48, RED = 0xd8352c, WHITE = 0xf3ead6, CORAL = 0xff8f7a, TEAL = 0x3f8f86, BLUE = 0x4b6fa5
const PAINT = 0xe4dfd2, KERBSTONE = 0xc4bbae, SNOW = 0xf2f6ff, WOOD = 0x8a6547, STONE = 0xa9a79c, STEEL = 0x3b4048, CONCRETE = 0xb4aea2, HEDGE = 0x5f7440
const FLAGS = [AMBER, YELLOW, 0x7fd8f5, WHITE, 0x8fd19e]
const AXLE = Math.PI / 2
/** Heights of the flat things on the ground (m): the verge, then the road, then what's painted on it, then any stream across it, then the kerbs. */
const Y = { verge: 0.03, road: 0.045, mark: 0.058, water: 0.064, kerb: 0.11 }
const CELL = 12 // a plot in the town (m), see Town.ts

/** The road's own colour, its ruts, its loose edges, and the stones on it. */
const ROAD: Record<Surface, { base: number; rut: number; loose: number; stone: number }> = {
  tarmac: { base: 0x4b4c57, rut: 0x35363e, loose: PAINT, stone: 0 },
  gravel: { base: 0xc3a57c, rut: 0xa5875f, loose: 0xd6bd96, stone: 0x94856f },
  sand: { base: 0xcfac71, rut: 0xb8935a, loose: 0xe9d29c, stone: 0xf0dcc0 },
  earth: { base: 0x80603f, rut: 0x5e432b, loose: 0x94744f, stone: 0x6f5c47 },
  snow: { base: 0xc6d2e6, rut: 0xa7b6d0, loose: SNOW, stone: 0xffffff },
  ice: { base: 0x9fcfe4, rut: 0xc4e6f2, loose: 0xe6f4fa, stone: 0xffffff },
  mud: { base: 0x4b3423, rut: 0x35241a, loose: 0x67482f, stone: 0x5a412c },
  water: { base: SHALLOW, rut: MIDDLE, loose: 0xdff1f0, stone: 0x8d8f8a },
}
/** Which surfaces leave ruts and loose edges behind. */
const soft = (s: Surface) => s !== 'tarmac' && s !== 'ice' && s !== 'water'
interface Spot { x: number; y: number; z: number; yaw: number }

/** Everything that stands still: the closed road, and whatever it was closed through. */
export class World {
  readonly root = new Group()
  readonly track: Track
  /** Where the red truck from the delivery games is parked: beside every track. */
  truck?: Truck
  private leafMaterial = flat()
  private glassMaterial = new MeshLambertMaterial({ vertexColors: true })
  private deckMaterial = flat()
  /** The bridge, and the roof of the tunnel, apart from the rest because they have to be seen through. */
  private deck = new Batch()
  private waves: Mesh[] = []
  private glints: Glints[] = []
  private pools?: InstancedMesh
  private crowd!: Crowd
  private lamps: { x: number; y: number; z: number }[] = []
  /** Where the big things are, so that nothing else is put there. */
  private taken: { x: number; z: number; r: number }[] = []

  private constructor(track: Track) { this.track = track }
  /** Builds a stage in slices of a few milliseconds at most, so that it can go up while something else is on the screen. */
  static *build(track: Track): Generator<void, World> {
    yield* plot(track)
    const w = new World(track), rand = seeded(track.def.id.length * 977 + 13), pick: Pick = list => list[Math.floor(rand() * list.length)]
    const kit: Kit = { ground: new Grid(50), solid: new Grid(50), leaves: new Grid(50), glass: new Grid(50), rand, pick }
    w.truck = w.space()
    if (w.truck) { redTruck(kit.solid.put(w.truck, w.truck.yaw + 0.04)); for (const o of [-3.4, 0, 3.4]) w.taken.push({ x: w.truck.x + Math.sin(w.truck.yaw) * o, z: w.truck.z + Math.cos(w.truck.yaw) * o, r: 2.4 }) }
    yield* w.road(kit)
    yield* w.barriers(kit)
    if (track.bridge) w.bridge(kit)
    if (track.def.tunnel) w.tunnel(kit, track.def.tunnel)
    yield* w.roadside(kit)
    if (track.def.looks[0][1] === 'town') {
      yield* blocks(kit, track, w.truck, { x: 30, z: 23, r: 18 })
      casino(kit.solid.put({ x: 30, z: 23 }), kit.glass.put({ x: 30, z: 23 }), kit)
    } else {
      yield* land(kit, track, (x, z) => w.look(x, z), (x, z) => w.clear(x, z, 1))
      yield* w.props(kit)
      yield* w.scenery(kit)
    }
    if (track.def.looks[0][1] === 'beach') w.sea(kit)
    w.crowd = new Crowd(w.stands(rand), rand); yield
    for (const [grid, material, cast] of [[kit.ground, flat(), false], [kit.solid, flat(), true], [kit.leaves, w.leafMaterial, true], [kit.glass, w.glassMaterial, false]] as const) for (const m of grid.meshes(material, cast)) { w.root.add(m); yield }
    if (track.bridge || track.def.tunnel) w.root.add(w.deck.mesh(w.deckMaterial))
    w.root.add(w.crowd.root, ...w.waves, ...w.glints.map(g => g.mesh)); w.lettering()
    return w
  }
  /** leaves: tint for every tree. light: how brightly the windows and lamps are lit, 0 to 1. */
  mood(leaves: number, light: number) {
    this.leafMaterial.color.set(leaves).multiplyScalar(1 + light * 0.5)
    this.glassMaterial.color.set(light > 0.4 ? 0x6b5a48 : 0xffffff)
    this.glassMaterial.emissive.set(0xffb04a).multiplyScalar(light)
    if (light < 0.4 || this.pools || !this.lamps.length) return
    const m = new Matrix4()
    this.pools = new InstancedMesh(new PlaneGeometry(19, 19).rotateX(-Math.PI / 2), glow(128, 128, 0xffa03c, (u, v) => 0.75 * light * Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2) ** 1.8), this.lamps.length)
    this.lamps.forEach((l, i) => this.pools!.setMatrixAt(i, m.makeTranslation(l.x, l.y + 0.13, l.z)))
    this.pools.frustumCulled = false; this.root.add(this.pools)
  }
  update(time: number) {
    this.crowd.update(time); for (const g of this.glints) g.update(time)
    this.waves.forEach((w, i) => { const t = time * 0.55 + i * 2.1; w.position.z = Math.sin(t) * 1.3 - i * 0.2; w.position.y = Math.sin(t) * -0.05 })
  }
  /** Fades the bridge or the roof of the tunnel while somebody is driving underneath it. */
  fade(beneath: boolean, dt: number) {
    if (!this.track.bridge && !this.track.def.tunnel) return
    const m = this.deckMaterial, to = beneath ? 0.11 : 1
    m.opacity += (to - m.opacity) * (1 - Math.exp(-9 * dt))
    if (m.opacity > 0.985 && !beneath) m.opacity = 1
    if (m.transparent !== m.opacity < 1) { m.transparent = m.opacity < 1; m.depthWrite = !m.transparent; m.needsUpdate = true }
  }

  /** What's beside the road at a distance round it, or anywhere on the map. */
  private lookAt(s: number): Look { const t = this.track.lap(s) / this.track.length; return this.track.def.looks.findLast(([from]) => t >= from)![1] }
  private look(x: number, z: number): Look {
    const { points, step, def } = this.track
    if (def.looks.length < 2) return def.looks[0][1]
    let best = Infinity, near = 0
    points.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; near = i } })
    return this.lookAt(near * step)
  }
  /** Points along the road, `d` to the right of its middle, and as high as it is. */
  private side(from: number, to: number, d: number | ((i: number) => number), y?: (i: number) => number): Point[] {
    const n = this.track.points.length, out: Point[] = []
    for (let i = from; i <= to; i++) { const p = this.track.point(i), k = this.track.open ? Math.min(i, n - 1) : (i + n) % n, o = typeof d === 'number' ? d : d(k); out.push([p.x - Math.cos(p.yaw) * o, p.z + Math.sin(p.yaw) * o, y ? y(k) : p.y]) }
    return out
  }
  /** Part of the bridge that has nothing under it but the other road. */
  private hangs(i: number) { const { bridge, step } = this.track; return !!bridge && Math.abs(this.track.gap(bridge.over, i * step)) < bridge.span }
  /** What the road at one point is drawn into, in the map's own coordinates. */
  private on(from: Grid, i: number) { const p = this.track.point(i), b = this.hangs(i) ? this.deck : from.at(p.x, p.z); b.offset = undefined; return b }
  private put(from: Grid, i: number, p: { x: number; z: number }, yaw: number, y: number, rx = 0) { const b = this.hangs(i) ? this.deck : from.at(p.x, p.z); b.offset = { x: p.x, y, z: p.z, ry: yaw, rx }; return b }
  private clear(x: number, z: number, r: number) { return this.taken.every(t => Math.hypot(t.x - x, t.z - z) > t.r + r) }
  private wet(x: number, z: number) { return !!this.track.def.water && inside([this.track.def.water], x, z) }

  private *road(kit: Kit) {
    const { ground, solid, rand } = kit, { track } = this, { points, half, edge, step, def } = track, n = points.length, last = track.open ? n - 1 : n, line = racingLine(track), wide = 2 * half
    const rag = Array.from({ length: n }, () => [rand(), rand()]), jag = (k: number, s: number) => rag[k][s > 0 ? 1 : 0]
    const kind = (i: number) => track.surface(i * step)
    for (let i = 0; i < last;) {
      yield
      const surface = kind(i), hangs = this.hangs(i)
      let j = i + 1
      while (j < last && j - i < 14 && kind(j) === surface && this.hangs(j) === hangs) j++
      const b = this.on(ground, i), { base, rut, loose, stone } = ROAD[surface], { verge, bank } = LAND[this.lookAt(i * step)], town = this.lookAt(i * step) === 'town'
      // The verge, and the bank where the road is above the ground.
      const out = (k: number, s: number) => s * (points[k].y > 0.05 || hangs ? edge + 0.75 : town ? edge + 3.4 : edge + 0.8 + jag(k, s) * 0.9)
      b.band(verge, this.side(i, j, k => out(k, -1)), this.side(i, j, k => out(k, 1)), Y.verge)
      if (!hangs && this.side(i, j, 0).some(p => p[2]! > 0.05)) for (const s of [-1, 1]) for (const [t0, t1, c] of [[0, 0.5, 1.04], [0.5, 1, 0.94]]) {
        const at = (t: number) => this.side(i, j, k => s * (edge + 0.75 + points[k].y * this.reach(k, s) * t), k => points[k].y * (1 - t))
        b.band(shade(bank, c), at(t0), at(t1), Y.verge)
      }
      b.band(base, this.side(i, j, -half - 0.1), this.side(i, j, half + 0.1), Y.road)
      if (surface !== 'water') for (let k = 0; k < 3; k++) { // repairs on tarmac, and damp or dusty patches elsewhere
        const w = 1 + rand() * 3, o = (rand() - 0.5) * (wide - w), a = i + Math.floor(rand() * 5), e = Math.min(j, a + 2 + Math.floor(rand() * 7))
        if (e > a) b.band(shade(base, soft(surface) ? 0.93 + rand() * 0.13 : 0.88 + rand() * 0.24), this.side(a, e, o - w / 2), this.side(a, e, o + w / 2), Y.road + 0.002 + k * 0.001)
      }
      if (surface === 'water') { // the stream goes over the road there, so this goes over that: bubbles, and foam and dry ground down both sides
        for (let k = i; k < j; k++) for (let q = 0; q < 3; q++) if (rand() < 0.2) { const p = track.beside(k * step, (rand() - 0.5) * (wide + 1)); b.disc(loose, 0.12 + rand() * 0.16, p.x, p.z, p.y + Y.water + 0.011, 7) }
        for (const s of [-1, 1]) b.band(verge, this.side(i, j, s * half), this.side(i, j, k => out(k, s)), Y.water + 0.012).band(loose, this.side(i, j, k => s * (half - 0.15 - jag(k, s) * 0.75)), this.side(i, j, k => s * (half + 0.25 + jag(k, -s) * 0.45)), Y.water + 0.014)
      } else {
        // Ruts or rubber on the way everybody goes, which shows the way round.
        const track = (o: number, w: number, c: Colour, y: number) => b.band(c, this.side(i, j, k => line.offset[k] + o - w * (soft(surface) ? 0.7 + jag(k, 1) * 0.6 : 1)), this.side(i, j, k => line.offset[k] + o + w * (soft(surface) ? 0.7 + jag(k, -1) * 0.6 : 1)), y)
        if (soft(surface)) { track(0, 1.75, shade(base, 0.94), Y.road + 0.006); for (const o of [-0.9, 0.9]) { track(o, 0.42, rut, Y.road + 0.008); track(o, 0.16, shade(rut, 0.86), Y.road + 0.0095) } }
        else if (surface === 'ice') for (let k = 0; k < 9; k++) { const a = i + Math.floor(rand() * (j - i)), o = (rand() - 0.5) * wide, w = 0.05 + rand() * 0.14, l = 2 + Math.floor(rand() * 4), skew = (rand() - 0.5) * 1.6; b.band(rand() < 0.6 ? rut : 0xeaf8fd, this.side(a, Math.min(j, a + l), q => o - w + skew * (q - a) / l), this.side(a, Math.min(j, a + l), q => o + w + skew * (q - a) / l), Y.road + 0.008) }
        else for (const o of [-0.85, 0.85]) track(o, 0.26, rut, Y.road + 0.009)
      }
      if (surface === 'mud') for (let k = 0; k < 5; k++) { // standing water, and splats
        const p = track.beside((i + rand() * (j - i)) * step, (rand() - 0.5) * wide * 0.86)
        b.poly(k < 2 ? 0x5f676b : shade(rut, 0.9), blot(k < 2 ? 0.7 + rand() * 0.8 : 0.4 + rand(), 9, rand, 0.4), { x: p.x, y: p.y + Y.road + 0.011 + k * 0.0006, z: p.z })
      }
      if (surface === 'tarmac') {
        for (const s of [-1, 1]) b.band(PAINT, this.side(i, j, s * (half - 0.42)), this.side(i, j, s * (half - 0.26)), Y.mark)
        for (let k = i; k < j; k += 7) b.band(shade(PAINT, 0.8), this.side(k, Math.min(j, k + 2), -0.08), this.side(k, Math.min(j, k + 2), 0.08), Y.mark)
      } else if (surface !== 'water') for (const s of [-1, 1]) { // what's been thrown to the sides
        b.band(loose, this.side(i, j, k => s * (half - 0.15 - jag(k, s) * 0.75)), this.side(i, j, k => s * (half + 0.25 + jag(k, -s) * 0.45)), Y.road + 0.012)
        if (soft(surface)) for (let k = 0; k < 7; k++) { const p = track.beside((i + rand() * (j - i)) * step, s * (half - 0.7 + rand() * 1.6)), r = 0.06 + rand() ** 2 * 0.2; b.blob(shade(stone, 0.85 + rand() * 0.3), r, { x: p.x, y: p.y + Y.road + r * 0.2, z: p.z, ry: rand() * 6 }, 0) }
      }
      // Whatever each surface has spilled on to the next.
      const next = kind(j)
      if (next !== surface && (j < last || !track.open)) for (let k = 0; k < 26; k++) {
        const back = rand() < 0.5, from = back ? next : surface, far = rand() ** 1.6 * 4.6, p = track.beside(j * step + (back ? -far : far), (rand() - 0.5) * wide)
        b.poly(ROAD[from].base, blot((from === 'water' ? 0.5 : 0.35) + rand() * 0.75 * (1.25 - far / 5), 8, rand, 0.45), { x: p.x, y: p.y + (next === 'water' || surface === 'water' ? Y.water : Y.road) + 0.016 + k * 0.0004, z: p.z })
      }
      i = j
    }
    // Streams, like the rivers in Tiny Tarmac 2 and 3: over the road from one side to the other, under the barriers, and as wide as the ford.
    for (const [from, to, what] of def.zones ?? []) if (what === 'water') {
      yield
      const mid = (from + to) / 2 * track.length, w = (to - from) * track.length / 2, { yaw } = track.at(mid), ux = Math.sin(yaw), uz = Math.cos(yaw), long = 46, line: (Spot & { half: number; off: boolean })[] = []
      for (const s of [-1, 1]) { // each way from the middle of the road
        let bendy = 0
        for (let o = s < 0 ? 2 : 0; o < edge + long; o += 2) {
          const p = track.beside(mid, s * o), k = Math.max(0, Math.min(1, (o - edge) / 16)), off = o > edge + 1
          let half = w * (1 - k * 0.55)
          bendy += (rand() - 0.5) * 1.4 * k
          const x = p.x + ux * bendy, z = p.z + uz * bendy
          const tight = () => o > edge + 4 && [-half, 0, half].some(h => track.room(x + ux * h, z + uz * h) < 0.6)
          while (half > 3 && tight()) half -= 0.5 // squeezes past a bend
          if (tight()) break
          line[s < 0 ? 'unshift' : 'push']({ x, y: 0, z, yaw: 0, half, off })
          if (off) this.taken.push({ x, z, r: half + 1.4 })
        }
      }
      if (line[0].z > line.at(-1)!.z) line.reverse() // down to the sea, where there is one
      line.forEach((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]; p.yaw = Math.atan2(b.x - a.x, b.z - a.z) })
      // Each strip goes as far as `share` of the way to the edge and `more` metres past it, and its own edges wander.
      const g = ground.at(line[0].x, line[0].z), strip = (colour: Colour, part: Spot[], share: number, more: number, y: number, rough: number) => {
        const side = (e: number) => { let stray = 0; return (part as typeof line).map((p): Point => { stray = stray * 0.6 + (rand() - 0.5) * rough; const d = e * (p.half * share + more + stray); return [p.x + ux * d, p.z + uz * d] }) }
        g.offset = undefined; g.band(colour, side(-1), side(1), y)
      }
      const start = line.findIndex(p => !p.off), end = line.findLastIndex(p => !p.off)
      for (const bank of [line.slice(0, start + 1), line.slice(end)]) if (bank.length > 1) { const { ground: soil, verge } = LAND[this.lookAt(mid)]; strip(shade(soil, 0.88), bank, 1, 4, 0.016, 2.4); strip(shade(verge, 1.1), bank, 1, 1.75, 0.02, 1.4) }
      strip(SHALLOW, line, 1, 0.3, Y.water, 0.9); strip(MIDDLE, line, 0.72, 0, Y.water + 0.003, 1.3); strip(DEEP, line, 0.36, 0, Y.water + 0.006, 1.8)
      const glints: Spot[] = []
      for (const p of line) {
        for (let k = p.half * 0.42; k > rand(); k--) { const d = (rand() - 0.5) * p.half * 1.66, on = rand() * 2; glints.push({ x: p.x + ux * d + Math.sin(p.yaw) * on, y: 0, z: p.z + uz * d + Math.cos(p.yaw) * on, yaw: p.yaw }) }
        if (p.off) for (const e of [-1, 1]) if (rand() < 0.8) { const d = e * (p.half - 0.6 + rand() * 3), x = p.x + ux * d, z = p.z + uz * d; if (track.room(x, z) > 1.4) edging(solid.at(x, z), this.lookAt(mid) === 'winter' ? SNOW : STONE, rand) }
      }
      this.glints.push(new Glints(glints, Y.water + 0.009, rand))
    }
    // Kerbs: red and white by turns, on a circuit.
    const stripe = Math.max(1, Math.round(1.6 / step))
    if (def.kerbs) for (const s of [-1, 1]) for (let i = 0; i < last; i++) {
      if (i % 60 === 0) yield
      const b = this.on(ground, i)
      if (track.kerb(i * step, s)) b.band(Math.floor(i / stripe) % 2 ? RED : 0xffffff, this.side(i, i + 1, s * (half - 0.2)), this.side(i, i + 1, s * (half + 1.35)), Y.kerb)
      else if (kind(i) === 'tarmac') b.band(KERBSTONE, this.side(i, i + 1, s * half), this.side(i, i + 1, s * (half + 0.26)), Y.mark + 0.01)
    }
    // The start: a chequered line, and a box for each car.
    const box = (colour: number, s: number, d: number, l: number, w: number, y = Y.mark + 0.03) => { const p = track.beside(track.line + s, d); ground.at(p.x, p.z).quad(colour, w, l, 0, 0, y, p.yaw) }
    const across = Math.floor((wide - 0.6) / 0.9)
    for (const s of track.open ? [0, track.goal] : [0]) for (let row = 0; row < 3; row++) for (let k = 0; k < across; k++) box((row + k) % 2 ? INK : 0xffffff, s + 0.45 + row * 0.9, (k - (across - 1) / 2) * 0.9, 0.9, 0.9)
    if (track.open) box(0xffffff, -1.4, 0, 0.18, 2.7)
    else for (let k = 0; k < 6; k++) { const g = grid(k); box(0xffffff, g.s + 2.6, g.d, 0.18, 2.7); for (const o of [-1.27, 1.27]) box(0xffffff, g.s + 1.9, g.d + o, 1.4, 0.16) }
  }
  /** How far the bank reaches out for each metre up: less where it would come down on the road under the bridge. */
  private reach(i: number, side: number) {
    const { bridge, step, points, edge } = this.track, p = points[i]
    if (!bridge || p.y < 1 || Math.abs(this.track.gap(bridge.over, i * step)) > 60) return BANK
    for (let k = BANK; k > 0.05; k -= 0.15) {
      const o = side * (edge + 0.75 + p.y * k), x = p.x - Math.cos(p.yaw) * o, z = p.z + Math.sin(p.yaw) * o
      let far = Infinity
      for (let j = -40; j <= 40; j++) { const u = this.track.point(Math.round(bridge.under / step) + j); far = Math.min(far, (u.x - x) ** 2 + (u.z - z) ** 2) }
      if (far > (edge + 1) ** 2) return k
    }
    return 0.02
  }
  /** The deck itself, the walls that hold up each end, and a sign to say how high it is. */
  private bridge({ solid }: Kit) {
    const { track, deck } = this, { bridge, edge, step } = track, { over, span } = bridge!, a = Math.round((over - span) / step), b = Math.round((over + span) / step), w = edge + 0.75
    deck.offset = undefined
    for (const s of [-1, 1]) { // the sides, as thin upright bands made of boxes
      for (let i = a; i < b; i += 2) { const p = track.beside((i + 1) * step, s * w); deck.offset = { x: p.x, y: p.y, z: p.z, ry: p.yaw }; deck.box(CONCRETE, 0.35, 0.95, step * 2 + 0.05, { y: -0.9 }).box(i % 4 ? RED : WHITE, 0.12, 0.42, step * 2 + 0.05, { x: s * -0.2 * -1, y: -0.62 }) }
    }
    deck.offset = undefined
    deck.band(0x6d6a64, this.side(a, b, -w), this.side(a, b, w), -0.8)
    for (const s of [a, b]) {
      const f = track.at(s * step), foot = edge + 0.75 + f.y * Math.min(this.reach(track.index(s * step), 1), this.reach(track.index(s * step), -1)), q = solid.put(f, f.yaw)
      q.taper(CONCRETE, foot * 2, f.y - 0.1, 0.9, w * 2, 0.9)
      for (let y = 1; y < f.y - 0.6; y += 1.1) q.box(shade(CONCRETE, 0.84), w * 2 + 0.05, 0.08, 0.96, { y })
      const out = s === a ? 1 : -1
      for (let k = 0; k < 9; k++) q.box(k % 2 ? INK : YELLOW, w * 2 / 9, 0.5, 0.06, { x: (k - 4) * w * 2 / 9, y: f.y - 1.5, z: out * 0.5 })
    }
  }

  /** A wall on one side, pillars and the sea on the other, and a promenade with hedges for a roof. */
  private tunnel({ solid, glass }: Kit, [from, to]: [number, number]) {
    const { track, deck } = this, { edge, step, length } = track, a = Math.round(from * length / step), b = Math.round(to * length / step), w = edge + 1.7, HEIGHT = 5.2, every = 4, TILE = 0xd9cfba
    this.deckMaterial.shadowSide = DoubleSide // the roof is a single sheet
    const strip = (c: Colour, d0: number, d1: number, y: number) => { deck.offset = undefined; deck.band(c, this.side(a, b, d0), this.side(a, b, d1), y) }
    strip(CONCRETE, -w, w, HEIGHT); for (const s of [-1, 1]) strip(0x5f7440, s * (w - 2.3), s * (w - 0.7), HEIGHT + 0.03)
    strip(0xc9b897, -w + 3.1, w - 3.1, HEIGHT + 0.03)
    for (let i = a, k = 0; i < b; i += every, k++) {
      const s = (i + every / 2) * step, l = every * step + 0.08
      for (const side of [-1, 1]) {
        const p = track.beside(s, side * (edge + 1.15)), q = solid.put(p, p.yaw), way = -side // towards the road is the other way round from right, seen in the model's own x
        if (side < 0) q.box(CONCRETE, 0.8, HEIGHT, l).box(TILE, 0.08, 2.7, l, { x: -way * 0.42, y: 0.9 }).box(TEAL, 0.1, 0.3, l, { x: -way * 0.43, y: 1.5 }).box(shade(TILE, 0.75), 0.1, HEIGHT - 0.9, 0.06, { x: -way * 0.43, y: 0.9, z: -l / 2 })
        else { q.box(CONCRETE, 0.8, 0.95, l).box(CONCRETE, 0.8, 0.8, l, { y: HEIGHT - 0.8 }); if (k % 2 === 0) q.box(shade(CONCRETE, 1.1), 0.75, HEIGHT, 0.75) }
        glass.put(p, p.yaw).box(0xffe9bd, 0.14, 0.24, l * 0.62, { x: -way * 0.5, y: HEIGHT - 0.75 })
        const o = track.beside(s, side * (w - 0.15)); deck.offset = { x: o.x, y: HEIGHT, z: o.z, ry: o.yaw }; deck.box(shade(CONCRETE, 1.12), 0.35, 0.7, l) // the parapet
        if (k % 2) { const h = track.beside(s, side * (w - 1.5)); deck.offset = { x: h.x, y: HEIGHT, z: h.z, ry: h.yaw }; deck.box(HEDGE, 1, 0.8, l * 1.5) }
        if (k % 6 === (side > 0 ? 3 : 0)) this.lamps.push(track.beside(s, side * (edge - 0.6)))
      }
      if (k % 2) { const m = track.at(s); glass.put(m, m.yaw).box(0xffe9bd, 0.3, 0.1, 1.7, { y: HEIGHT - 0.35 }) }
    }
    for (const [i, out] of [[a, -1], [b, 1]]) { // a portal at each end
      const f = track.point(i)
      deck.offset = { x: f.x, y: HEIGHT, z: f.z, ry: f.yaw }
      deck.box(CONCRETE, w * 2 + 0.6, 1.5, 0.7, { y: -0.6 }).box(shade(CONCRETE, 1.15), w * 2 + 1, 0.2, 0.95, { y: 0.9 })
      for (let k = 0; k < 11; k++) deck.box(k % 2 ? INK : YELLOW, w * 2 / 11, 0.45, 0.06, { x: (k - 5) * w * 2 / 11, y: -0.45, z: out * 0.38 })
      for (const side of [-1, 1]) solid.put(track.beside(i * step, side * (edge + 1.25)), f.yaw).box(shade(CONCRETE, 1.08), 1.2, HEIGHT, 1)
    }
    deck.offset = undefined
  }

  private *barriers({ solid, rand }: Kit) {
    const { track } = this, { edge, step, points } = track, n = points.length, every = 2, last = track.open ? n - 1 : n
    const bend = (i: number) => track.bends.some(b => { const o = track.open ? i * step - b.from + 8 : track.lap(i * step - b.from + 8); return o > 0 && o < b.to - b.from + 22 })
    for (const s of [-1, 1]) for (let i = 0; i < last; i += every) {
      if (i % 60 === 0) yield
      const [a, c] = this.side(i, i + every, s * (edge + 0.22)).filter((_, k) => k % every === 0), l = Math.hypot(c[0] - a[0], c[1] - a[1]) + 0.06, yaw = Math.atan2(c[0] - a[0], c[1] - a[1])
      const mid = track.point(i + 1), b = this.put(solid, i, { x: (a[0] + c[0]) / 2, z: (a[1] + c[1]) / 2 }, yaw, mid.y, -Math.atan(mid.slope)), k = Math.floor(i / every), tight = bend(i)
      const look = this.lookAt(i * step)
      if (this.hangs(i)) b.box(CONCRETE, 0.42, 0.72, l).box(k % 2 ? RED : WHITE, 0.46, 0.2, l, { y: 0.72 })
      else if (look === 'forest') {
        const r = 0.36 + (k * 7 % 5) * 0.02, c0 = [0x7a5a40, 0x8a6547, 0x6b4f3a][k % 3], log = (y: number, x: number) => b.cylinder(shade(c0, y ? 1.12 : 1), r, l + 0.16, { x, y, z: -l / 2 - 0.08, rx: AXLE }, 8).cylinder(0xd9ad6e, r * 0.8, l + 0.24, { x, y, z: -l / 2 - 0.12, rx: AXLE }, 8)
        if (tight) { log(r, 0.1 * s); log(r + 0.62, 0.02) } else { log(r, 0); if (k % 5 === 0) b.box(0x5f4531, 0.16, 1.15, 0.16, { x: s * 0.45 }).box(k % 2 ? RED : WHITE, 0.18, 0.22, 0.18, { x: s * 0.45, y: 0.9 }) }
      } else if (look === 'beach') {
        if (tight) { const c0 = [RED, BLUE, YELLOW, TEAL][Math.floor(k / 5) % 4]; for (let q = 0; q < 4; q++) b.box((q + k * 4) % 2 ? WHITE : c0, 0.1, 1.02, l / 4 + 0.01, { y: 0.12, z: (q - 1.5) * l / 4 }); b.box(WOOD, 0.13, 1.35, 0.13, { z: -l / 2 }).blob(0xe9d29c, 0.7, { sy: 0.32, sz: 1.6, sx: 0.8 }, 1) }
        else { b.blob(shade(0xe9d29c, 0.95 + rand() * 0.08), 0.8, { sy: 0.42 + rand() * 0.14, sz: 1.7, sx: 0.75 }, 1); if (k % 3 === 0) b.box(WHITE, 0.13, 1.1, 0.13).box(CORAL, 0.15, 0.2, 0.15, { y: 0.75 }); b.box(0xd9c49a, 0.05, 0.05, l, { y: 0.92 }) }
      } else if (look === 'farm') {
        if (tight) { b.box(shade(0xe0bd62, 0.94 + rand() * 0.12), 0.85, 0.62, l - 0.05).box(shade(0xe0bd62, 0.72), 0.87, 0.64, 0.07, { z: -l / 5 }).box(shade(0xe0bd62, 0.72), 0.87, 0.64, 0.07, { z: l / 5 }); if (k % 2) b.box(shade(0xe0bd62, 1.05), 0.8, 0.56, l * 0.94, { y: 0.62 }) }
        else { b.box(0x6d4f38, 0.18, 1.12, 0.18, { z: -l / 2 }); for (const y of [0.38, 0.82]) b.box(WOOD, 0.08, 0.15, l + 0.04, { y }) }
      } else if (look === 'winter') {
        b.blob(shade(SNOW, 0.95 + rand() * 0.05), 0.95, { sx: 0.75, sy: (tight ? 0.95 : 0.7) + rand() * 0.2, sz: 1.55, x: s * 0.2 }, 1)
        if (k % 4 === 0) b.cylinder(0xe8743a, 0.07, 1.9, { x: s * 0.1 }, 6).cylinder(0xfff4d8, 0.08, 0.24, { x: s * 0.1, y: 1.3 }, 6).cylinder(INK, 0.08, 0.18, { x: s * 0.1, y: 1.86 }, 6)
      } else if (look === 'village') {
        b.box(shade(STONE, 0.86), 0.5, 0.72, l); for (let q = 0; q < 6; q++) b.box(shade(STONE, 0.84 + rand() * 0.34), 0.56, 0.2, 0.42, { y: 0.03 + Math.floor(q / 3) * 0.3, z: (q % 3 - 1) * l / 3 + (q > 2 ? 0.16 : 0) }); for (let q = 0; q < 3; q++) b.box(shade(STONE, 0.95 + rand() * 0.2), 0.5, 0.26, l / 3 - 0.06, { y: 0.7, z: (q - 1) * l / 3, rz: 0.08 })
      } else if (tight) b.taper(k % 2 ? RED : WHITE, 0.55, 0.85, l, 0.3, l).box(k % 2 ? shade(RED, 1.15) : 0xffffff, 0.32, 0.06, l, { y: 0.84 })
      else { const ad = [GREEN, AMBER, GREEN, 0x2f3138][Math.floor(k / 4) % 4]; b.box(ad, 0.16, 0.95, l).box(0xe9e2d2, 0.24, 0.1, l, { y: 0.93 }).box(0xb9b2a5, 0.5, 0.16, l) }
    }
    if (track.open) for (const i of [0, n - 1]) { const f = points[i], b = solid.put(f, f.yaw); for (let k = 0; k < 9; k++) b.taper(k % 2 ? RED : WHITE, edge * 2 / 9, 0.95, 0.55, edge * 2 / 9, 0.3, { x: (k - 4) * edge * 2 / 9 }) }
    // Arrows round the outside of each corner, and tyres on the way out of it.
    for (const b of track.bends) {
      const out = -b.side, look = this.lookAt((b.from + b.to) / 2)
      if ((b.to - b.from) / b.radius > 0.5) for (const o of [-5.4, 0, 5.4]) {
        const p = track.board(b, o), { way } = p
        if (track.room(p.x, p.z) < 0.4 || p.y > 0.4 || !this.clear(p.x, p.z, 0.5)) continue
        const q = solid.put(p, p.yaw)
        q.box(STEEL, 0.12, 1.1, 0.12, { x: -0.7 }).box(STEEL, 0.12, 1.1, 0.12, { x: 0.7 }).box(YELLOW, 2.3, 1.15, 0.12, { y: 1, rx: -0.25 })
        for (const v of [-0.55, 0.35]) for (const h of [-1, 1]) q.box(INK, 0.72, 0.2, 0.06, { x: v * way + 0.1 * way, y: 1.5 + h * 0.21, z: 0.07 + -h * 0.06, rz: -h * way * 0.72, rx: -0.25 })
      }
      if (look === 'circuit' || look === 'town') for (let s = b.to - 12; s < b.to + 4; s += 1.05) {
        const p = track.beside(s, out * (edge + 1.05)), t = solid.at(p.x, p.z), c = rand() < 0.3 ? WHITE : 0x2b2c33
        if (track.room(p.x, p.z) > 0.5 && p.y < 0.1 && !track.inside(s, 1)) t.cylinder(c, 0.5, 0.85, {}, 9).cylinder(0x17181c, 0.26, 0.03, { y: 0.85 }, 8)
      }
    }
  }

  /** The first place with room for a truck beside a straight, a bit further round on each track. */
  private space(): Truck | undefined {
    const { track } = this, { edge, def } = track, town = def.looks[0][1] === 'town', all = Math.floor((track.length - 22) / 11), from = Math.floor(all * (0.25 + def.id.length % 4 * 0.15))
    const apart = [...def.zones ?? []].filter(z => z[2] === 'water')
    for (let i = 0; i < all; i++) for (const side of [1, -1]) {
      const s = 14 + ((from + i) % all + 0.5) * 11, t = s / track.length, spots = [-4.2, -2, 0, 2, 4.2].flatMap(o => [1.4, 4.6].map(d => track.beside(s + o, side * (edge + d))))
      if (s > 60 && s < track.length - 60 && !track.inside(s, 12) && [-6, 0, 6].every(o => !track.at(s + o).curve) && !apart.some(([a, b]) => t > a - 0.03 && t < b + 0.03) && spots.every(({ x, z, y }) => track.room(x, z) > 1 && y < 0.05 && (!town || !street(Math.round(x / CELL), Math.round(z / CELL))) && !inside([...def.parks ?? [], ...def.water ? [def.water] : []], x, z))) return track.beside(s, side * (edge + 3.1))
    }
  }
  /** Lampposts, lanterns, bunting, and the arch at each end. */
  private *roadside(kit: Kit) {
    const { track } = this, { edge } = track, { solid, rand } = kit
    let k = 0
    for (let s = 14; s < track.length - 8; s += 11, k++) for (const side of [-1, 1]) {
      if (side < 0) yield
      const look = this.lookAt(s), lamp = (k + (side > 0 ? 1 : 0)) % 2 === 0, p = track.beside(s, side * (edge + (lamp ? 1.5 : 2.3)))
      if (look !== 'town' && look !== 'village' && look !== 'winter' || track.room(p.x, p.z) < 0.8 || p.y > 0.05 || track.inside(s, 3) || this.wet(p.x, p.z) || !this.clear(p.x, p.z, 0.6)) continue
      const yaw = p.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + Math.PI // the arm reaches over the road
      if (look === 'winter') { // a storm lantern on a pole
        if (!lamp) continue
        solid.put(p, yaw).cylinder(0x5f4531, 0.1, 2.9, {}, 6).box(0x5f4531, 0.09, 0.09, 1.2, { y: 2.75, z: -0.4 }).cone(STEEL, 0.3, 0.24, { y: 2.55, z: -0.9 }, 8).blob(SNOW, 0.26, { y: 2.92, sy: 0.6 }, 1)
        kit.glass.put(p, yaw).cylinder(0xf0ead6, 0.2, 0.42, { y: 2.13, z: -0.9 }, 8); this.lamps.push(track.beside(s, side * (edge - 0.2)))
      } else if (lamp) {
        solid.put(p, yaw).cylinder(STEEL, 0.22, 0.5, {}, 7).cylinder(0x4a515c, 0.11, 5.1, { y: 0.4 }, 6, 0.08).box(0x4a515c, 0.1, 0.1, 1.7, { y: 5.4, z: -0.75 }).taper(STEEL, 0.56, 0.22, 0.95, 0.36, 0.7, { y: 5.42, z: -1.6 })
        kit.glass.put(p, yaw).box(0xf0ead6, 0.46, 0.08, 0.8, { y: 5.34, z: -1.6 }); this.lamps.push(track.beside(s, side * (edge - 0.6)))
      } else if (rand() < 0.5 && look === 'town' && this.clear(p.x, p.z, 1.4)) (rand() < 0.75 ? palm : tree)(kit, p.x, p.z)
    }
    // Bunting over the straights where people live, and near the start everywhere.
    for (let s = 44; s < track.length - 20; s += 46) {
      const look = this.lookAt(s)
      if (![-6, 0, 6].every(o => !track.at(s + o).curve && track.at(s + o).y < 0.05) || look !== 'circuit' && look !== 'town' && look !== 'village' && s > 60) continue
      const yaw = track.at(s).yaw, span = edge + 0.8
      if (track.beneath(s, 6) || track.inside(s, 6)) continue
      for (const o of [-span, span]) { const p = track.beside(s, o); solid.at(p.x, p.z).cylinder(0xe9e2d2, 0.09, 6.4, {}, 6).blob(YELLOW, 0.2, { y: 6.5 }) }
      const count = Math.round(span * 2 / 0.95)
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count, p = track.beside(s, -span + 2 * span * t), y = 6.3 - Math.sin(Math.PI * t) * 1.1
        solid.at(p.x, p.z).add(FLAG, FLAGS[i % FLAGS.length], { x: 0, y: y - 0.35, z: 0, ry: yaw, rx: 0.9, sx: 0.36, sy: 0.75, sz: 0.05 }).box(0xe9e2d2, 1, 0.04, 0.04, { y, ry: yaw })
      }
    }
    // The arch, with its lights towards the grid.
    for (const s of track.open ? [track.line, track.line + track.goal] : [track.line]) {
      const g = track.at(s), b = solid.put(g, g.yaw), w = edge + 0.9
      for (const o of [-w, w]) b.box(STEEL, 0.6, 6, 0.6, { x: o }).box(AMBER, 0.8, 0.5, 0.8, { x: o })
      b.box(GREEN, w * 2 + 0.6, 1.3, 0.35, { y: 5 }).box(STEEL, w * 2 + 0.6, 0.12, 0.9, { y: 6.3 })
      const squares = Math.floor(w * 2 / 0.6)
      for (let i = 0; i < squares; i++) for (const row of [0, 1]) b.box((i + row) % 2 ? INK : 0xffffff, 0.6, 0.04, 0.45, { x: (i - (squares - 1) / 2) * 0.6, y: 6.42, z: (row - 0.5) * 0.45 })
    }
  }
  /** Tents, tractors and snowmen, wherever there's room for them. */
  private *props(kit: Kit) {
    const { track } = this, { edge, def } = track, next = new Map<Look, number>()
    for (let s = 20; s < track.length - 10; s += 7) for (const side of [-1, 1]) {
      yield
      const look = this.lookAt(s), list = PROPS[look], from = next.get(look) ?? 0
      for (let i = 0; i < Math.min(4, list.length); i++) { // the next one that fits
        const [room, draw] = list[(from + i) % list.length], p = track.beside(s, side * (edge + room + 1.7 + kit.rand() * 1.4))
        if (track.room(p.x, p.z) < room + 0.6 || !this.clear(p.x, p.z, room) || def.water && p.z + room > def.water[1] || this.look(p.x, p.z) !== look) continue
        const ry = p.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2)
        draw(kit.solid.put(p, ry), kit.glass.put(p, ry), kit); this.taken.push({ x: p.x, z: p.z, r: room })
        next.set(look, from + i + 1); break
      }
    }
  }
  private *scenery(kit: Kit) {
    const { track } = this, xs = track.points.map(p => p.x), zs = track.points.map(p => p.z), OUT = 60, EACH = 7
    for (let x = Math.min(...xs) - OUT; x < Math.max(...xs) + OUT; x += EACH) for (let z = Math.min(...zs) - OUT; z < Math.max(...zs) + OUT; z += EACH) {
      const u = x + (kit.rand() - 0.5) * EACH, v = z + (kit.rand() - 0.5) * EACH, room = track.room(u, v)
      if (room < 1.4 || this.wet(u, v + 3) || !this.clear(u, v, 1.6)) continue
      scatter(kit, this.look(u, v), u, v, room); yield
    }
  }
  /** The tide, in bands from the beach outwards, and the edge of each wave as something that moves. */
  private sea({ ground, solid, rand }: Kit) {
    const [, z0] = this.track.def.water!, xs = this.track.points.map(p => p.x), x0 = Math.floor(Math.min(...xs) / 24) * 24 - 96, x1 = Math.max(...xs) + 96
    const edge = (z: number, k: number, deep: number) => (x: number): Point => [x, z + Math.sin(x * 0.07 + k) * 1.3 + Math.sin(x * 0.19 + k * 2) * 0.6, deep]
    for (let x = x0; x < x1; x += 24) {
      const g = ground.at(x + 12, z0 + 6); g.offset = undefined
      const row = (f: (x: number) => Point) => Array.from({ length: 9 }, (_, i) => f(x + i * 3))
      g.band(0xe6cf98, row(u => [u, z0 - 0.1, 0]), row(u => [u, z0 + 14, -0.9]), 0).band(0xc9a970, row(u => { const p = edge(z0 + 2.4, 0.4, 0)(u); return [p[0], p[1], -(p[1] - z0) * 0.0645] }), row(u => [u, z0 + 14, -0.9]), 0.02)
      const far: [number, number][] = [[4.6, 0x8fd0cf], [8.5, 0x6fbfc6], [14, 0x54a9b8], [23, 0x4594aa], [36, 0x3b829d], [110, 0x3b829d]]
      for (let i = 1; i < far.length; i++) g.band(far[i - 1][1], row(edge(z0 + far[i - 1][0], i, 0)), row(edge(z0 + far[i][0], i + 1, 0)), -0.24)
      for (let i = 0; i < 9; i++) g.band(0xa8dcd9, ...((u, v, l) => [[[u, v], [u + l, v + 0.2]], [[u, v + 0.2], [u + l, v + 0.42]]] as [Point[], Point[]])(x + rand() * 22, z0 + 9 + rand() * 50, 1.5 + rand() * 4), -0.22)
    }
    const line = (z: number, k: number, w: number, y: number, colour: number) => { const b = new Batch(), a: Point[] = [], c: Point[] = []; for (let x = x0; x < x1; x += 2) { a.push(edge(z, k, 0)(x)); const p = edge(z + w * (0.7 + 0.5 * Math.abs(Math.sin(x * 0.37))), k, 0)(x); c.push(p) } b.band(colour, a, c, y); return b.mesh(new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false }), false) }
    this.waves = [line(z0 + 4.4, 1, 1.1, -0.18, 0xffffff), line(z0 + 8.6, 2, 0.6, -0.17, 0xeefaf8), line(z0 + 14.6, 3, 0.5, -0.16, 0xd8f0ee)]
    // Somebody is always out there.
    for (let x = x0 + 40; x < x1 - 30; x += 46 + rand() * 30) {
      const b = solid.put({ x, z: z0 + 22 + rand() * 14 }, rand() * 6, -0.3), hull = [WHITE, RED, BLUE, YELLOW][Math.floor(rand() * 4)]
      b.taper(shade(hull, 0.9), 1.3, 0.8, 4, 1.9, 4.8).box(0xc79a63, 1.5, 0.06, 4, { y: 0.78 }).cylinder(0xe9e2d2, 0.07, 6, { y: 0.7 }, 6)
      for (let i = 0; i < 6; i++) b.box(i % 2 ? WHITE : hull, 0.06, 0.82, 2.4 - i * 0.38, { y: 1.5 + i * 0.8, z: -(2.4 - i * 0.38) / 2 - 0.1, ry: 0.12 })
    }
    for (let x = x0 + 60; x < x1 - 50; x += 58) { const b = solid.put({ x, z: z0 + 7 }, 0, -0.6); for (let i = 0; i < 9; i++) b.box(shade(0x6b5140, 0.85 + (i % 3) * 0.14), 0.42, 1.3 + (i % 2) * 0.2 - i * 0.07, 0.42, { z: i * 1.25 - 5 }) } // groynes
  }

  /** Where people stand: all along the start, and round the outside of the corners. */
  private stands(rand: () => number) {
    const { track } = this, { edge } = track, spots: Spot[] = []
    const row = (from: number, to: number, side: number, each: number) => { for (let s = from; s < to; s += each) for (const back of [0, 1.1]) {
      if (rand() < 0.25 || track.open && s < 2 || track.inside(s, 2)) continue
      const p = track.beside(s + rand() * 0.5, side * (edge + 1.25 + back + rand() * 0.3))
      if (p.y < 0.05 && track.room(p.x, p.z) > 0.9 && this.clear(p.x, p.z, 0.3) && !this.wet(p.x, p.z)) spots.push({ x: p.x, y: 0, z: p.z, yaw: p.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2) })
    } }
    for (const l of track.open ? [track.line, track.line + track.goal] : [track.line]) for (const side of [-1, 1]) row(l - 34, l + 26, side, 1.15)
    for (const b of track.bends) { const mid = (b.from + b.to) / 2; row(mid - 14, b.to - 13, -b.side, 1.3); row(mid - 4, mid + 4, b.side, 1.5) }
    return spots
  }
  /** Lettering on the tarmac, once the font has loaded. */
  private lettering() {
    const { track } = this, texts = ['LOOSE ENDS', 'SLOW', 'SIDEWAYS', 'MIND THE GRAVEL', 'KEEP LEFT-ISH', 'NO PARKING']
    void document.fonts.load('italic 900 100px Barlow').then(() => {
      let k = 0
      for (let s = track.line + 24; s < track.length - 50; s += 9) {
        if ([-12, 0, 12].some(o => track.at(s + o).curve || track.at(s + o).y > 0 || track.surface(s + o) !== 'tarmac') || track.beneath(s, 12) || track.inside(s, 10)) continue
        const p = track.beside(s, 0), t = texts[k++ % texts.length]
        this.root.add(words(t, '#e4dfd2', Math.min(track.half * 1.7, t.length * 1.6), p.x, p.z, p.yaw + Math.PI, Y.mark + 0.012)); s += 60
      }
    })
  }
  dispose() { dispose(this.root) }
}
/** One flag of the bunting, hanging point down. */
const FLAG = new ConeGeometry(1, 1, 3).rotateX(Math.PI)

/** Everyone who came to watch. They bounce. */
class Crowd {
  readonly root = new Group()
  private bodies: InstancedMesh
  private heads: InstancedMesh
  private people: (Spot & { size: number; beat: number; jump: number })[]
  constructor(spots: Spot[], rand: () => number) {
    const b = new Batch(), h = new Batch(), tint = new Color()
    b.cylinder(0xffffff, 0.32, 0.95, {}, 7, 0.24).box(0xffffff, 0.86, 0.2, 0.22, { y: 0.66, z: 0.12, rx: -0.3 })
    h.blob(0xffffff, 0.25, { y: 1.16 })
    this.bodies = new InstancedMesh(b.geometry(), flat(), spots.length); this.heads = new InstancedMesh(h.geometry(), flat(), spots.length)
    this.people = spots.map(s => ({ ...s, size: 0.9 + rand() * 0.3, beat: rand() * 6, jump: rand() < 0.5 ? 0.12 + rand() * 0.3 : 0 }))
    spots.forEach((_, i) => {
      this.bodies.setColorAt(i, tint.set([CORAL, 0x3f7fd0, YELLOW, 0x37b78c, WHITE, 0x8d5bd1, 0x5a6470, 0xf27fb2][Math.floor(rand() * 8)]))
      this.heads.setColorAt(i, tint.set([0xf0c9a4, 0xc98f62, 0x8a5a3c, 0x5b3b29, 0xe3b48c][Math.floor(rand() * 5)]))
    })
    this.bodies.castShadow = true
    for (const m of [this.bodies, this.heads]) m.frustumCulled = false
    this.root.add(this.bodies, this.heads); this.update(0)
  }
  private m = new Matrix4(); private q = new Quaternion(); private p = new Vector3(); private s = new Vector3()
  update(time: number) {
    const { m, q, p, s } = this
    this.people.forEach((o, i) => {
      m.compose(p.set(o.x, o.y + o.jump * Math.abs(Math.sin(time * 5 + o.beat)), o.z), q.setFromAxisAngle(UP, o.yaw), s.setScalar(o.size))
      this.bodies.setMatrixAt(i, m); this.heads.setMatrixAt(i, m)
    })
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true
  }
}
const UP = new Vector3(0, 1, 0)
