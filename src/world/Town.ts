import { Batch, shade } from '../Shapes'
import type { Colour } from '../Shapes'
import type { Track } from '../game/Track'
import type { Area } from '../game/Tracks'
import { TRAFFIC } from '../models'
import { inside } from './Kit'
import type { Kit, Truck } from './Kit'

const YELLOW = 0xffbe3d, INK = 0x24262c
const TARMAC = 0x4b4c57, PAVING = 0xa39a90, PAINT = 0xe4dfd2, GRASS = 0x87964f, HEDGE = 0x5f7440, WATER = 0x4f8a97
const RED = 0xd8352c, WHITE = 0xf3ead6
const ROOFS = [0x8a6d60, 0x7a6158, 0x6d6670, 0x5d6472, 0x8f7c68, 0x6b6064], WALLS = [0xe6d9c0, 0xd8c3a0, 0xcdbfb2, 0xb9886a, 0xdccfc4]
const FELT = [0x6b6d75, 0x7b766f, 0x8c8478, 0x5f6670], AWNINGS = [0x3f8f86, 0x4b6fa5, 0xc98a3c, 0x7a6aa8, 0x5b8f52]
/** Heights of the flat things on the ground (m). */
const Y = { street: 0.005 }
const CELL = 12, OUT = 6 // size of a building plot (m), and how many of them are drawn outside the track
const mod = (a: number, b: number) => ((a % b) + b) % b
/** Every sixth column of plots is a street, and every fifth row. */
const down = (c: number) => mod(c, 6) === 2, over = (r: number) => mod(r, 5) === 2
export const street = (c: number, r: number) => down(c) || over(r)

/** Fills the map with building plots, side streets, parks and water, wherever the road isn't. */
export function* blocks(kit: Kit, track: Track, truck?: Truck, clearing?: { x: number; z: number; r: number }): Generator<void> {
  const { def, edge, points } = track, { ground, solid, glass, rand, pick } = kit
  const xs = points.map(p => p.x), zs = points.map(p => p.z), water = def.water ? [def.water] : [], parks = def.parks ?? []
  const c0 = Math.floor(Math.min(...xs) / CELL) - OUT, c1 = Math.ceil(Math.max(...xs) / CELL) + OUT, r0 = Math.floor(Math.min(...zs) / CELL) - OUT, r1 = Math.ceil(Math.max(...zs) / CELL) + OUT
  const key = (c: number, r: number) => `${c},${r}`, used = new Set<string>()
  /** From the middle of the road to the nearest edge of a plot (m). */
  const near = (c: number, r: number) => {
    let best = Infinity
    for (const p of points) { const dx = Math.max(Math.abs(p.x - c * CELL) - CELL / 2, 0), dz = Math.max(Math.abs(p.z - r * CELL) - CELL / 2, 0); best = Math.min(best, dx * dx + dz * dz) }
    return Math.sqrt(best)
  }
  const gaps = new Map<string, number>(), gap = (c: number, r: number) => { const k = key(c, r); let v = gaps.get(k); if (v === undefined) gaps.set(k, v = near(c, r)); return v }
  const wet = (c: number, r: number) => inside(water, c * CELL, r * CELL), green = (c: number, r: number) => inside(parks, c * CELL, r * CELL)
  const road = (c: number, r: number) => street(c, r) && !green(c, r)
  const clear = edge + 3, ends: End[] = []
  const free = (c: number, r: number) => c >= c0 && c <= c1 && r >= r0 && r <= r1 && !used.has(key(c, r)) && !road(c, r) && !wet(c, r) && !green(c, r) && gap(c, r) > clear
  if (truck) for (const o of [-4, 0, 4]) for (const w of [-3, 0, 3]) { const { x, z, yaw } = truck; used.add(key(Math.round((x + Math.sin(yaw) * o + Math.cos(yaw) * w) / CELL), Math.round((z + Math.cos(yaw) * o - Math.sin(yaw) * w) / CELL))) } // nothing else goes there
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    yield
    const x = c * CELL, z = r * CELL, g = ground.at(x, z)
    if (wet(c, r)) { g.quad(shade(WATER, 0.94 + rand() * 0.1), CELL, CELL, 0, 0, -0.6); for (let i = 0; i < 2; i++) g.quad(shade(WATER, 1.25), 2 + rand() * 3, 0.16, (rand() - 0.5) * 8, (rand() - 0.5) * 10, -0.59); continue }
    if (road(c, r)) {
      const both = down(c) && over(r)
      g.quad(shade(PAVING, 0.95), CELL, CELL, 0, 0, 0)
      if (down(c)) g.quad(shade(TARMAC, 1.02 + rand() * 0.06), 7.4, CELL, 0, 0, Y.street)
      if (over(r)) g.quad(shade(TARMAC, 1.02 + rand() * 0.06), CELL, 7.4, 0, 0, Y.street + 0.002)
      if (!both) for (const o of [-3, 3]) g.quad(shade(PAINT, 0.85), down(c) ? 0.16 : 2.6, down(c) ? 2.6 : 0.16, down(c) ? 0 : o, down(c) ? o : 0, Y.street + 0.006)
      if (!both && gap(c, r) > clear) for (const s of [-1, 1]) { // the next plot is on the track: shut the street, and let the traffic build up
        const [dx, dz] = down(c) ? [0, s] : [s, 0]
        if (gap(c + dx, r + dz) <= clear && !wet(c + dx, r + dz)) ends.push([x + dx * CELL / 2, z + dz * CELL / 2, Math.atan2(dx, dz), !road(c - dx, r - dz) ? 1 : 3])
      }
      continue
    }
    if (green(c, r) && gap(c, r) > edge - 4) {
      g.quad(shade(GRASS, 0.92 + rand() * 0.12), CELL, CELL, 0, 0, 0.02)
      if (gap(c, r) > clear - 1 && !(clearing && Math.hypot(clearing.x - x, clearing.z - z) < clearing.r)) for (let i = 0; i < 2; i++) (rand() < 0.6 ? palm : tree)(kit, x + (i ? 3 : -3) + (rand() - 0.5) * 4, z + (rand() - 0.5) * 9)
      if (rand() < 0.5) for (let i = 0; i < 9; i++) g.disc(pick([0xe8d9a0, 0xd9a6b8, 0xf0ead6]), 0.16, (rand() - 0.5) * 11, (rand() - 0.5) * 11, 0.028, 5)
      continue
    }
    g.quad(shade(PAVING, 0.86 + rand() * 0.05), CELL, CELL, 0, 0, 0)
    for (let i = 0; i < 4; i++) g.quad(shade(PAVING, 0.8), CELL, 0.09, 0, i * 3 - 4.5, 0.012).quad(shade(PAVING, 0.8), 0.09, CELL, i * 3 - 4.5, 0, 0.012)
    if (!free(c, r)) { if (!used.has(key(c, r))) pavement(kit, track, x, z); continue }
    const kind = pick(['terrace', 'shops', 'tower', 'shops', 'terrace', 'green'] as const), limit = kind === 'tower' ? 1 : rand() < 0.35 ? 2 : 3
    let w = 1, d = 1
    while (w < limit && free(c + w, r)) w++
    if (w === 1) while (d < limit && free(c, r + d)) d++
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) used.add(key(c + i, r + j))
    const long = Math.max(w, d), cx = (c + (w - 1) / 2) * CELL, cz = (r + (d - 1) / 2) * CELL, turn = d > 1 || w === 1 && rand() < 0.5 ? Math.PI / 2 : 0
    let room = Infinity
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) room = Math.min(room, gap(c + i, r + j) - edge)
    if (kind === 'green') {
      for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) garden(kit, (c + i) * CELL, (r + j) * CELL)
    } else if (kind === 'tower') tower(solid.put({ x: cx, z: cz }, turn), glass.put({ x: cx, z: cz }, turn), kit, Math.min(9 + rand() * 17, 5 + room * 0.75))
    else (kind === 'terrace' ? terrace : shops)(solid.put({ x: cx, z: cz }, turn), glass.put({ x: cx, z: cz }, turn), kit, long * CELL - 1.6)
  }
  for (const e of ends) { closed(kit, track, e, ends); yield }
  if (def.water) harbour(kit, def.water, track)
}

/** The bits left over between the barriers and the buildings: whatever was there before the race came. */
function pavement(kit: Kit, track: Track, x: number, z: number) {
  const { solid, rand, pick } = kit, taken: [number, number][] = []
  for (let i = 0; i < 7 && taken.length < 3; i++) {
    const px = x + (rand() - 0.5) * 8.4, pz = z + (rand() - 0.5) * 8.4, room = track.distance(px, pz) - track.edge
    if (room < 5 || taken.some(([a, b]) => Math.hypot(a - px, b - pz) < 4.6)) continue
    taken.push([px, pz])
    const b = solid.put({ x: px, z: pz }, track.points.reduce((a, b) => Math.hypot(b.x - px, b.z - pz) < Math.hypot(a.x - px, a.z - pz) ? b : a).yaw + (rand() < 0.5 ? Math.PI : 0)), what = rand(), stripe = pick(AWNINGS)
    if (what < 0.3) { b.box(shade(PAVING, 0.7), 2.3, 0.4, 2.3).box(0x5d4a3a, 1.9, 0.06, 1.9, { y: 0.38 }); palm(kit, px, pz) }
    else if (what < 0.5) { // a parked car, facing along the road
      const t = TRAFFIC[0]
      t.build(b, pick(t.colours))
      for (const s of [-1, 1]) for (const w of [-0.3, 0.3]) b.cylinder(INK, 0.42, 0.3, { x: s - 0.15, y: 0.42, z: w * t.length, rz: -Math.PI / 2 }, 9)
    } else if (what < 0.72) for (const [u, v] of [[-1.3, -0.8], [1.3, 0.7]]) { // a café
      b.cylinder(0xe9e2d2, 0.55, 0.08, { x: u, y: 0.8, z: v }, 10).box(0x4a515c, 0.1, 2.3, 0.1, { x: u, z: v }).cone(stripe, 1.25, 0.5, { x: u, y: 2.2, z: v }, 8)
      for (const a of [0, 2.1, 4.2]) b.box(0x8a6b4c, 0.42, 0.5, 0.42, { x: u + Math.cos(a) * 0.95, z: v + Math.sin(a) * 0.95, ry: a })
    } else if (what < 0.88) { // a market stall
      b.box(0x9a774f, 3.2, 0.9, 1.4)
      for (let k = 0; k < 6; k++) b.box(k % 2 ? 0xf1e8d6 : stripe, 0.6, 0.08, 2.4, { x: (k - 2.5) * 0.6, y: 2.3, rx: 0.16 }).blob(pick([0xc77f45, 0x8fa24d, 0xd0a04a, RED]), 0.27, { x: (k - 2.5) * 0.5, y: 1, z: 0.62 })
      for (const s of [-1, 1]) for (const v of [-0.6, 0.6]) b.box(0x7b6048, 0.09, 2.3, 0.09, { x: s * 1.5, z: v })
    } else b.box(RED, 1.05, 2.5, 1.05).box(0xf3ead6, 1.1, 0.26, 1.1, { y: 2.1 }).box(shade(RED, 1.1), 1.2, 0.16, 1.2, { y: 2.5 }).box(0x9fc4cc, 1.09, 1.5, 0.7, { y: 0.45 }) // a phone box
  }
}

type End = [x: number, z: number, yaw: number, queue: number]
/** The end of a side street: a barrier, a sign, and everybody who didn't know. `yaw` points at the track. */
function closed({ solid, rand, pick }: Kit, track: Track, end: End, ends: End[]) {
  const [x, z, yaw, queue] = end
  const b = solid.put({ x, z }, yaw)
  for (const o of [-2.6, 0, 2.6]) { for (let i = 0; i < 5; i++) b.box(i % 2 ? RED : 0xffffff, 0.48, 0.42, 0.12, { x: o + (i - 2) * 0.48, y: 0.75, z: -1.6 }); for (const s of [-1, 1]) b.box(0x3b4048, 0.1, 1.2, 0.7, { x: o + s, z: -1.6 }) }
  b.box(RED, 2.9, 0.95, 0.1, { y: 1.35, z: -1.75 }).box(0xffffff, 2.5, 0.22, 0.12, { y: 1.72, z: -1.77 })
  let back = -3.6
  for (let i = 0; i < queue && back > -CELL * 1.7; i++) {
    const t = TRAFFIC[rand() < 0.5 ? 0 : Math.floor(rand() * TRAFFIC.length)], at = back - t.length / 2, px = 1.85 + (rand() - 0.5) * 0.3
    const hits = [-1, 0, 1].some(e => {
      const u = x + Math.cos(yaw) * px + Math.sin(yaw) * (at + e * t.length / 2), v = z - Math.sin(yaw) * px + Math.cos(yaw) * (at + e * t.length / 2)
      return track.distance(u, v) < track.edge + 2 || ends.some(o => o !== end && Math.hypot(o[0] - Math.sin(o[2]) * 1.6 - u, o[1] - Math.cos(o[2]) * 1.6 - v) < 3.6)
    })
    if (hits) { back -= 2; continue } // the track runs across here at an angle, or the street is shut at both ends
    b.offset = { x: x + Math.cos(yaw) * px + Math.sin(yaw) * at, z: z - Math.sin(yaw) * px + Math.cos(yaw) * at, ry: yaw + (rand() - 0.5) * 0.06 }
    t.build(b, pick(t.colours))
    for (const s of [-1, 1]) { b.box(0xff4a3a, 0.34, 0.2, 0.08, { x: s * 0.75, y: 0.75, z: -t.length / 2 - 0.02 }); for (const w of [-0.3, 0.3]) b.cylinder(INK, 0.42, 0.3, { x: s * 1 - 0.15, y: 0.42, z: w * t.length, rz: -Math.PI / 2 }, 9) }
    back -= t.length + 0.8 + rand() * 0.7
  }
}
function garden(kit: Kit, x: number, z: number) {
  const { ground, solid, rand } = kit, g = ground.at(x, z)
  g.quad(shade(GRASS, 0.92 + rand() * 0.12), CELL - 1.4, CELL - 1.4, 0, 0, 0.02).quad(0xbfa983, 1.4, CELL, 0, 0, 0.026)
  for (const s of [-1, 1]) hedge(kit, x + s * (CELL / 2 - 0.9), z, 0.7, CELL - 1.8, 0.8)
  solid.at(x, z).box(0x7d5d43, 0.5, 0.45, 1.8, { x: 1.4, z: 1 })
  tree(kit, x - 3, z - 2.6); tree(kit, x + 3.2, z + 3)
}
/** An office block, with its windows lit at whatever hour. */
function tower(b: Batch, glass: Batch, { rand, pick }: Kit, height: number) {
  const w = 8.6 + rand() * 1.6, d = 8.6 + rand() * 1.6, wall = pick([0x8b96a3, 0xa7a9ad, 0x76838f, 0xb7b0a4, 0x6f7a8c]), floors = Math.max(2, Math.round(height / 3)), top = floors * 3
  b.box(wall, w, top, d).box(shade(wall, 0.72), w - 0.8, 0.06, d - 0.8, { y: top })
  for (const s of [-1, 1]) b.box(shade(wall, 1.12), w + 0.1, 0.6, 0.3, { y: top, z: s * (d / 2 - 0.12) }).box(shade(wall, 1.12), 0.3, 0.6, d, { x: s * (w / 2 - 0.12), y: top })
  for (let f = 0; f < floors; f++) for (const s of [-1, 1]) {
    glass.box(shade(0x5f8a9c, 0.8 + rand() * 0.5), w - 1, 1.5, 0.08, { y: f * 3 + 1, z: s * (d / 2 + 0.01) }).box(shade(0x5f8a9c, 0.8 + rand() * 0.5), 0.08, 1.5, d - 1, { x: s * (w / 2 + 0.01), y: f * 3 + 1 })
    for (let k = -1; k <= 1; k++) b.box(wall, 0.3, 1.6, 0.12, { x: k * w / 4, y: f * 3 + 0.95, z: s * (d / 2 + 0.03) }).box(wall, 0.12, 1.6, 0.3, { x: s * (w / 2 + 0.03), y: f * 3 + 0.95, z: k * d / 4 })
  }
  b.box(0xb9bcbe, 2.4, 1.1, 1.9, { x: -w * 0.2, y: top, z: d * 0.18 }).box(shade(wall, 0.85), 2.6, 1.7, 2.6, { x: w * 0.2, y: top, z: -d * 0.18 })
  if (rand() < 0.35) b.cylinder(0xd5d2ca, 2.1, 0.08, { x: -w * 0.18, y: top + 0.1, z: -d * 0.2 }, 16).box(YELLOW, 0.3, 0.03, 1.5, { x: -w * 0.18 - 0.5, y: top + 0.19, z: -d * 0.2 }).box(YELLOW, 0.3, 0.03, 1.5, { x: -w * 0.18 + 0.5, y: top + 0.19, z: -d * 0.2 }).box(YELLOW, 0.9, 0.03, 0.3, { x: -w * 0.18, y: top + 0.19, z: -d * 0.2 }) // a helipad, for somebody important
  else if (rand() < 0.4) b.cylinder(0x8d9196, 0.08, 4, { x: w * 0.2, y: top + 1.7, z: -d * 0.18 }, 6).blob(RED, 0.2, { x: w * 0.2, y: top + 5.7, z: -d * 0.18 })
}
/** The harbour wall, yachts, and a railing for leaning on. */
function harbour({ solid, rand, pick }: Kit, [x0, z0, x1]: Area, track: Track) {
  const wall = Math.ceil((z0 - CELL / 2) / CELL) * CELL - CELL / 2
  for (let x = Math.max(x0, -270); x < Math.min(x1, 270); x += 4) {
    const b = solid.at(x, wall)
    b.box(0x9d9384, 4, 0.95, 0.6, { y: -0.65, z: 0.2 })
    if (track.distance(x, wall) > track.edge + 0.8) b.box(0x3b4048, 4, 0.09, 0.09, { y: 1, z: 0 }).box(0x3b4048, 0.1, 1, 0.1, { z: 0 })
  }
  for (let x = -230; x < 240; x += 34 + rand() * 26) {
    const b = solid.put({ x, z: wall + 8 + rand() * 12 }, Math.PI / 2 + (rand() - 0.5) * 0.1, -0.6), long = 9 + rand() * 7, hull = pick([0xf6f3ea, 0xe9e2d2, 0x2f4f74, 0xf6f3ea])
    b.prism(hull, [[1.6, -long / 2], [1.6, long * 0.28], [0, long / 2], [-1.6, long * 0.28], [-1.6, -long / 2]].map(([u, v]): [number, number] => [u, v]).reverse(), 1.1, {}, 1.04, 0x9a7550)
    b.box(WHITE, 2, 1.3, long * 0.4, { y: 1.1, z: -long * 0.14 }).box(shade(hull, 1.2), 2.3, 0.14, long * 0.44, { y: 2.4, z: -long * 0.14 })
  }
}

/** A palm: a leaning trunk, and nine drooping leaves. */
export function palm({ solid, rand }: Kit, x: number, z: number, h = 4 + rand() * 1.8) {
  const b = solid.at(x, z), lean = rand() * 6.3, off = (t: number) => ({ x: Math.cos(lean) * t * t * 0.9, z: Math.sin(lean) * t * t * 0.9 }), green = 0x5f8f4a
  for (let i = 0; i < 7; i++) { const t = i / 7, p = off(t); b.cylinder(shade(0x9a7a58, i % 2 ? 0.86 : 1.05), 0.24 - t * 0.07, h / 7 + 0.05, { ...p, y: t * h }, 7) }
  const p = off(1)
  for (let i = 0; i < 9; i++) { const a = i * 0.698 + rand() * 0.3, c = shade(green, 0.8 + rand() * 0.45), u = Math.sin(a), v = Math.cos(a); b.box(c, 0.62, 0.07, 1.5, { x: p.x + u * 0.75, y: h + 0.12, z: p.z + v * 0.75, ry: a, rx: -0.1 }).box(shade(c, 0.86), 0.5, 0.06, 1.3, { x: p.x + u * 2, y: h - 0.2, z: p.z + v * 2, ry: a, rx: 0.62 }) }
  for (let i = 0; i < 4; i++) b.blob(0x8a5a34, 0.17, { x: p.x + Math.cos(i * 1.6) * 0.25, y: h - 0.05, z: p.z + Math.sin(i * 1.6) * 0.25 }, 0)
}
export function tree({ solid, leaves, rand }: Kit, x: number, z: number, r = 1.6 + rand() * 0.9) {
  solid.at(x, z).cylinder(0x6b5140, 0.18, r * 1.3, {}, 6)
  const b = leaves.at(x, z), light = 0.74 + rand() * 0.16
  b.blob(shade(0xffffff, light * 0.66), r, { y: r * 1.5, sy: 0.75, ry: rand() * 6 })
  for (let i = 0, a = rand() * 6; i < 5; i++, a += 1.26 + rand() * 0.3) { // clumps round the crown, lighter towards the top
    const q = r * (0.42 + rand() * 0.16), high = rand()
    b.blob(shade(0xffffff, light * (0.8 + high * 0.24)), q, { x: Math.cos(a) * r * 0.62, y: r * (1.75 + high * 0.35), z: Math.sin(a) * r * 0.62, sy: 0.85, ry: rand() * 6, rx: rand() })
  }
  b.blob(shade(0xffffff, light * 1.12), r * 0.5, { x: -r * 0.1, y: r * 2.2, z: -r * 0.1, sy: 0.8, ry: rand() * 6 })
}
export function hedge({ solid, rand }: Kit, x: number, z: number, w: number, d: number, h = 1) { solid.at(x, z).box(shade(HEDGE, 0.86 + rand() * 0.28), w, h * (0.9 + rand() * 0.2), d) }

/** Lays something flat on one side of a pitched roof. `down` runs from 0 at the ridge to 1 at the gutter. */
const onRoof = (b: Batch, colour: Colour, w: number, l: number, x: number, down: number, side: number, y: number, h: number, d: number, thick = 0.05) => {
  const pitch = Math.atan2(h, d / 2)
  b.box(colour, w, thick, l, { x, y: y + h * (1 - down), z: side * down * d / 2, rx: side * pitch })
}
export function terrace(b: Batch, glass: Batch, { rand, pick }: Kit, length: number) {
  const n = Math.max(1, Math.round(length / 5.2)), w = length / n, d = 8, wall = pick(WALLS), tile = pick(ROOFS)
  for (let i = 0; i < n; i++) {
    const x = -length / 2 + w * (i + 0.5), top = 4.3 + (i % 2) * 0.18 + rand() * 0.15, h = 2.3, roof = shade(tile, 0.86 + rand() * 0.3), deep = d + 0.7
    b.box(rand() < 0.3 ? pick(WALLS) : shade(wall, 0.95 + rand() * 0.1), w, top, d, { x })
    b.gable(roof, wall, w, h, deep, { x, y: top })
    for (const s of [-1, 1]) {
      for (const v of [0.24, 0.46, 0.68, 0.9]) onRoof(b, shade(roof, 0.8), w, 0.07, x, v, s, top, h, deep, 0.03)
      if (rand() < 0.45) { const v = 0.35 + rand() * 0.25, u = x + (rand() - 0.5) * w * 0.4; onRoof(b, 0xd9d4c8, 1.1, 1.4, u, v, s, top, h, deep, 0.09); onRoof(glass, 0x5f8a9c, 0.86, 1.16, u, v, s, top, h, deep, 0.13) }
      else if (rand() < 0.25) for (let k = 0; k < 3; k++) onRoof(b, 0x2f3c55, 0.95, 1.5, x - 1.05 + k * 1.05, 0.5, s, top, h, deep, 0.1) // solar panels
      b.box(pick([0x4f6f7a, 0x8a5f7a, 0x5d7d56, 0xc6a353]), 0.95, 2.1, 0.1, { x: x - w * 0.24, z: s * (d / 2 + 0.03) })
      for (const [u, v] of [[0.2, 0.9], [0.2, 2.7], [-0.24, 2.7]]) glass.box(0x54707f, 1.1, 1.1, 0.1, { x: x + w * u, y: v, z: s * (d / 2 + 0.02) })
      b.box(shade(HEDGE, 0.85 + rand() * 0.3), w * 0.5, 0.7, 0.45, { x: x + w * 0.2, z: s * (d / 2 + 0.45) })
      if (rand() < 0.5) b.box(pick([0x4d6b4f, 0x4a5a78, 0x5b5b5b]), 0.5, 0.95, 0.5, { x: x - w * 0.44, z: s * (d / 2 + 0.4) }) // wheelie bin
    }
    b.box(shade(roof, 0.7), w, 0.16, 0.3, { x, y: top + h - 0.06 })
    b.box(shade(wall, 0.72), 0.75, 1.5, 1.3, { x: x + w / 2 - 0.4, y: top + h - 0.75 }).box(shade(wall, 0.55), 0.9, 0.14, 1.45, { x: x + w / 2 - 0.4, y: top + h + 0.72 })
    for (const z of [-0.36, 0.05, 0.42]) b.cylinder(0xa86f50, 0.13, 0.42, { x: x + w / 2 - 0.4, y: top + h + 0.85, z }, 7)
    if (rand() < 0.4) b.cylinder(0xd5d2ca, 0.38, 0.08, { x: x - w * 0.3, y: top + h * 0.75, z: 1.2, rx: 1.1 }, 9) // satellite dish
  }
}
function shops(b: Batch, glass: Batch, { rand, pick }: Kit, length: number) {
  const n = Math.max(1, Math.round(length / 9)), w = length / n, d = 8.3
  for (let i = 0; i < n; i++) {
    const x = -length / 2 + w * (i + 0.5), top = 4.2 + rand() * 2.2, wall = pick(WALLS), felt = pick(FELT), stripe = pick(AWNINGS)
    b.box(wall, w - 0.1, top, d, { x })
    b.box(felt, w - 0.7, 0.05, d - 0.6, { x, y: top })
    for (const s of [-1, 1]) b.box(shade(wall, 0.88), w - 0.1, 0.5, 0.3, { x, y: top, z: s * (d / 2 - 0.15) }).box(shade(wall, 0.88), 0.3, 0.5, d, { x: x + s * (w / 2 - 0.2), y: top })
    for (let k = 0; k < 4; k++) { const pw = 1 + rand() * 3, pd = 0.8 + rand() * 2.5; b.box(shade(felt, 0.84 + rand() * 0.3), pw, 0.02, pd, { x: x + (rand() - 0.5) * (w - 1.2 - pw), y: top + 0.05 + k * 0.004, z: (rand() - 0.5) * (d - 1.2 - pd) }) }
    // One thing in each quarter of the roof.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const u = x + sx * w * 0.24, v = sz * d * 0.23, y = top + 0.05, what = rand()
      if (what < 0.2) { b.box(0xb9bcbe, 1.5, 0.9, 1.5, { x: u, y, z: v }).cylinder(0x4a4d55, 0.55, 0.06, { x: u, y: y + 0.9, z: v }, 12); for (const a of [0, 1.57]) b.box(0x8d9196, 1, 0.03, 0.14, { x: u, y: y + 0.97, z: v, ry: a + 0.4 }) } // air conditioning
      else if (what < 0.4) { b.box(0xd9d4c8, 2.1, 0.3, 1.5, { x: u, y, z: v }); glass.box(0x6b97a6, 1.8, 0.1, 1.2, { x: u, y: y + 0.28, z: v }) } // skylight
      else if (what < 0.52) { b.cylinder(0x8a6b4c, 0.95, 1.5, { x: u, y: y + 0.4, z: v }, 10).cone(0x5d6067, 1.1, 0.6, { x: u, y: y + 1.9, z: v }, 10) } // water tank
      else if (what < 0.66) { // washing line
        for (const s of [-1, 1]) b.box(0xb7b2a6, 0.08, 1.6, 0.08, { x: u + s * 1.5, y, z: v })
        b.box(0xe9e6de, 3, 0.03, 0.03, { x: u, y: y + 1.5, z: v })
        for (let k = 0; k < 4; k++) b.box(pick([0xf1ede2, 0x7fa3b8, 0xd9b45f, 0xa9c08d, 0xe3b7c0]), 0.5, 0.9, 0.05, { x: u - 1.05 + k * 0.7, y: y + 0.6, z: v, rx: 0.5 })
      } else if (what < 0.78) { b.box(0x7b6048, 1.7, 0.35, 1.1, { x: u, y, z: v }); for (let k = 0; k < 6; k++) b.blob(k % 2 ? 0x7d9050 : 0x93a35c, 0.26, { x: u - 0.6 + (k % 3) * 0.6, y: y + 0.45, z: v - 0.25 + Math.floor(k / 3) * 0.5 }) } // planter
      else if (what < 0.86) { b.cylinder(0x8d9196, 0.24, 0.8, { x: u, y, z: v }, 8).cylinder(0x6b6e75, 0.34, 0.12, { x: u, y: y + 0.8, z: v }, 8) } // flue
      else if (what < 0.93) { b.cylinder(0xf1e8d6, 1.05, 0.1, { x: u, y: y + 1.5, z: v }, 8).cylinder(stripe, 0.7, 0.1, { x: u, y: y + 1.56, z: v }, 8).box(0x5b4636, 0.08, 1.5, 0.08, { x: u, y, z: v }) } // parasol
    }
    for (const s of [-1, 1]) {
      const z = s * d / 2, strips = Math.round((w - 1.2) / 0.55), a = (w - 1.2) / strips
      for (let k = 0; k < strips; k++) b.box(k % 2 ? 0xf1e8d6 : stripe, a, 0.07, 1.25, { x: x - (w - 1.2) / 2 + a * (k + 0.5), y: 2.6, z: z + s * 0.55, rx: s * 0.36 })
      b.box(shade(stripe, 0.7), w - 1, 0.65, 0.14, { x, y: 3, z: z + s * 0.02 })
      glass.box(0x7fa9b4, w - 1.6, 1.7, 0.08, { x, y: 0.6, z: z + s * 0.02 })
      if (rand() < 0.6) for (let k = 0; k < 3; k++) b.box(0x9a774f, 0.62, 0.5, 0.5, { x: x - 1.6 + k * 0.75, z: z + s * 0.34 }).blob(pick([0xc77f45, 0x8fa24d, 0xd0a04a]), 0.24, { x: x - 1.6 + k * 0.75, y: 0.55, z: z + s * 0.34 })
    }
  }
}
