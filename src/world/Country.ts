import { Batch, shade } from '../Shapes'
import type { Colour } from '../Shapes'
import type { Track } from '../game/Track'
import type { Look } from '../game/Tracks'
import { TRAFFIC } from '../models'
import { blot, inside } from './Kit'
import type { Draw, Kit } from './Kit'
import { palm, terrace, tree } from './Town'

const RED = 0xd8352c, CREAM = 0xf3ead6, YELLOW = 0xffbe3d, CORAL = 0xff8f7a, TEAL = 0x3f8f86, BLUE = 0x4b6fa5, WOOD = 0x8a6547, DARKWOOD = 0x5f4531, STEEL = 0x8f949c, DARK = 0x26272d, STRAW = 0xe0bd62, STONE = 0xa9a79c, CUT = 0xd9ad6e, SNOW = 0xf2f6ff, GREEN = 0x1f5a48, GLASS = 0x54707f
const pair = (f: (side: number) => void) => { f(-1); f(1) }
const AXLE = -Math.PI / 2

/** The ground, the road's edges, and what the banks under a bridge are made of. */
export interface Land { ground: number; patches: number[]; verge: number; bank: number }
export const LAND: Record<Look, Land> = {
  forest: { ground: 0x7f8f4c, patches: [0x74864a, 0x8b9a52, 0x6c7a44, 0x8f8654], verge: 0x8d8456, bank: 0x7d6a48 },
  beach: { ground: 0xe6cf98, patches: [0xdfc58a, 0xecd8a6, 0xe2ca92], verge: 0xdcc187, bank: 0xcfb27a },
  farm: { ground: 0x7d9450, patches: [0x748b4b, 0x879d58, 0x6f8446], verge: 0x6f6a42, bank: 0x6b5a3c },
  winter: { ground: 0xe4eaf6, patches: [0xd9e1f1, 0xeef2fb, 0xd3dcee], verge: 0xd5deee, bank: 0xc9d4e8 },
  circuit: { ground: 0x7f9a4c, patches: [0x88a354], verge: 0x92a05a, bank: 0x7d8a4e },
  town: { ground: 0x8f877f, patches: [], verge: 0xa39a90, bank: 0xa39a90 },
  village: { ground: 0x86a055, patches: [0x7c964e, 0x92ab5f], verge: 0x9a9468, bank: 0x7d8a4e },
}

/** A fir tree, about 4.5 m high. */
export function conifer(b: Batch, green: Colour, k: number, x = 0, z = 0, snow = false, y = 0) {
  b.cylinder(0x5a3b2a, 0.24 * k, k, { x, y, z }, 6)
  for (let i = 0; i < 4; i++) { const r = (2 - i * 0.44) * k, v = y + (0.7 + i * 1.02) * k; b.cone(shade(green, 0.76 + i * 0.13), r, 1.9 * k, { x, y: v, z, ry: i * 0.5 }, 9); if (snow) b.cone(SNOW, r * 0.82, 1.5 * k, { x, y: v + 0.42 * k, z, ry: i * 0.5 }, 9) }
}
const rock = (b: Batch, s: number, rand: () => number, colour: Colour = STONE, x = 0, z = 0) => b.blob(shade(colour, 0.75 + rand() * 0.35), s, { x, y: s * 0.25, z, sy: 0.75, ry: rand() * 6, rx: rand() }, 0)
/** A steep hill in soft steps, with trees on. */
export function hill(b: Batch, r: number, h: number, rand: () => number, layers: readonly number[], trees: readonly number[], snow: boolean) {
  const shape = blot(1, Math.max(11, Math.round(r * 0.6)), rand, 0.2), steps = 6
  let y = -0.2, k = 1
  for (let i = 0; i < steps; i++) {
    const t = h * (0.8 + rand() * 0.4) / steps, ring = shape.map(([u, v], j): [number, number] => { const w = r * k * (1 + Math.sin(j * 2.1 + i * 1.3) * 0.03); return [u * w, v * w] })
    b.prism(shade(layers[i % layers.length], 0.94 + rand() * 0.1), ring, t, { y }, 0.9, shade(layers[(i + 1) % layers.length], 1.05))
    y += t; k *= 0.86
    for (let j = 0; j < r * k * 0.5; j++) { const a = rand() * 6.3, d = r * k * (i === steps - 1 ? Math.sqrt(rand()) * 0.8 : 0.9 + rand() * 0.12); conifer(b, trees[Math.floor(rand() * trees.length)], 0.8 + rand() * 0.6, Math.cos(a) * d, Math.sin(a) * d, snow, y - 0.2) }
  }
  for (let i = 0; i < r * 0.7; i++) { const a = rand() * 6.3, d = r * (0.99 + rand() * 0.12); rock(b, 0.4 + rand() ** 2 * 1.5, rand, STONE, Math.cos(a) * d, Math.sin(a) * d) }
}
/** A stack of logs lying along x. */
function logs(b: Batch, x: number, z: number, long: number, across: number, high: number, r: number, rand: () => number) {
  for (let j = 0; j < high; j++) for (let i = 0; i < across - j; i++) {
    const o = x + (rand() - 0.5) * 0.5 - long / 2, y = r + j * r * 1.75, v = z + (i - (across - j - 1) / 2) * r * 2
    b.cylinder(shade([0x7a5a40, 0x8a6547, 0x6b4f3a][Math.floor(rand() * 3)], 0.9 + rand() * 0.25), r, long, { x: o, y, z: v, rz: AXLE }, 9).cylinder(CUT, r * 0.86, long + 0.06, { x: o - 0.03, y, z: v, rz: AXLE }, 9)
  }
}
/** A small animal on four legs, facing +z before it is turned. */
function beast(b: Batch, x: number, z: number, ry: number, k: number, coat: Colour, mane: Colour, neck = 0.6) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u: number, v: number, y: number) => ({ x: x + (u * c + v * s) * k, z: z + (-u * s + v * c) * k, y: y * k, ry })
  for (const u of [-0.26, 0.26]) for (const v of [-0.6, 0.6]) b.box(shade(coat, 0.7), 0.18 * k, 0.9 * k, 0.18 * k, at(u, v, 0))
  b.box(coat, 0.75 * k, 0.75 * k, 1.7 * k, at(0, 0, 0.75)).box(coat, 0.4 * k, neck * k, 0.45 * k, at(0, 0.85, 1.25)).box(coat, 0.42 * k, 0.42 * k, 0.85 * k, at(0, 1.15, 1.2 + neck * 0.8)).box(mane, 0.14 * k, (neck + 0.1) * k, 0.5 * k, at(0, 0.62, 1.4)).box(mane, 0.14 * k, 0.6 * k, 0.16 * k, at(0, -0.92, 0.75))
}
function sheep(b: Batch, x: number, z: number, ry: number, k = 1) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u: number, v: number, y: number) => ({ x: x + (u * c + v * s) * k, z: z + (-u * s + v * c) * k, y: y * k, ry })
  for (const u of [-0.25, 0.25]) for (const v of [-0.4, 0.4]) b.box(DARK, 0.13 * k, 0.5 * k, 0.13 * k, at(u, v, 0))
  b.blob(0xf1ead9, 0.62 * k, { ...at(0, 0, 0.82), sz: 1.35, sy: 0.85 }, 1).blob(0xf1ead9, 0.3 * k, at(0, 0.62, 1.12), 1).box(DARK, 0.3 * k, 0.34 * k, 0.42 * k, at(0, 0.92, 0.88))
}
function cow(b: Batch, x: number, z: number, ry: number, colour: Colour) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u: number, v: number, y: number) => ({ x: x + u * c + v * s, z: z - u * s + v * c, y, ry })
  for (const u of [-0.32, 0.32]) for (const v of [-0.7, 0.7]) b.box(shade(colour, 0.7), 0.22, 0.7, 0.22, at(u, v, 0))
  b.box(colour, 0.95, 0.9, 2, at(0, 0, 0.6)).box(0xf0e8d8, 0.97, 0.4, 0.7, at(0, 0.2, 1.12)).box(0x6b4632, 0.55, 0.55, 0.7, at(0, 1.3, 1.1)).box(0xe8b8a8, 0.45, 0.28, 0.2, at(0, 1.7, 1.12)).box(CREAM, 1, 0.1, 0.12, at(0, 1.15, 1.66))
}
function bale(b: Batch, x: number, z: number, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry)
  b.cylinder(STRAW, 0.8, 1.3, { x: x - c * 0.65, y: 0.8, z: z + s * 0.65, ry, rz: AXLE }, 12); for (const o of [-0.35, 0.25]) b.cylinder(shade(STRAW, 0.8), 0.82, 0.1, { x: x + c * o, y: 0.8, z: z - s * o, ry, rz: AXLE }, 12)
}
function fence(b: Batch, x0: number, z0: number, x1: number, z1: number, colour: Colour = WOOD) {
  const l = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0), n = Math.round(l / 2.2)
  for (let i = 0; i <= n; i++) b.box(shade(colour, 0.8), 0.2, 1.15, 0.2, { x: x0 + (x1 - x0) * i / n, z: z0 + (z1 - z0) * i / n })
  for (const y of [0.45, 0.85]) b.box(colour, l, 0.12, 0.08, { x: (x0 + x1) / 2, y, z: (z0 + z1) / 2, ry })
}
const roofs = (b: Batch, roof: Colour, w: number, h: number, rise: number, d: number, rand: () => number, snow: boolean) => { // courses, odd tiles, and snow
  const pitch = Math.atan2(rise, d / 2), on = (c: Colour, wide: number, long: number, x: number, down: number, s: number, thick: number) => b.box(c, wide, thick, long, { x, y: h + rise * (1 - down), z: s * down * d / 2, rx: s * pitch })
  for (const s of [-1, 1]) {
    for (let i = 1; i < 6; i++) on(shade(roof, 0.8), w, 0.08, 0, i / 6, s, 0.05)
    if (snow) on(SNOW, w + 0.15, Math.hypot(d / 2, rise) * 0.86, 0, 0.42, s, 0.22)
    else for (let i = 0; i < 7; i++) on(shade(roof, 0.84 + rand() * 0.34), 0.7 + rand() * 1.3, 0.5, (rand() - 0.5) * (w - 1.6), 0.15 + rand() * 0.7, s, 0.06)
  }
}
/** A log cabin with a porch, facing +z. */
const cabin = (roof: Colour, snow = false): Draw => (b, g, { rand }) => {
  const w = 8.6, d = 5.8, h = 2.8, rise = 2.5, wall = 0x8a5f3e
  b.box(wall, w, h, d); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.box(shade(wall, i % 2 ? 0.8 : 1.14), w + 0.4, h / 5 - 0.06, 0.16, { y: i * h / 5, z: s * (d / 2 + 0.05) })
  b.gable(roof, wall, w + 1, rise, d + 1.4, { y: h }); roofs(b, roof, w + 1, h, rise, d + 1.4, rand, snow); b.box(snow ? SNOW : shade(roof, 0.7), w + 1.2, 0.2, 0.4, { y: h + rise - 0.04 })
  b.box(0x9b7b66, 0.95, rise + 0.9, 0.95, { x: w * 0.3, y: h, z: -d * 0.16 }).box(snow ? SNOW : 0x7b5f4e, 1.2, 0.2, 1.2, { x: w * 0.3, y: h + rise + 0.9, z: -d * 0.16 })
  b.box(WOOD, w, 0.22, 1.9, { z: d / 2 + 0.9 }).box(snow ? SNOW : shade(roof, 1.1), w + 0.4, 0.14, 2.2, { y: 2.45, z: d / 2 + 1, rx: 0.2 }); for (const u of [-w / 2 + 0.2, 0, w / 2 - 0.2]) b.box(DARKWOOD, 0.16, 2.3, 0.16, { x: u, z: d / 2 + 1.8 })
  b.box(0x3f5f4a, 1.1, 2, 0.12, { x: -0.4, z: d / 2 + 0.1 }); pair(s => g.box(GLASS, 1.3, 1, 0.14, { x: s * 2.6, y: 1.1, z: d / 2 + 0.08 }))
  for (let i = 0; i < 12; i++) b.cylinder(shade(WOOD, 0.85 + rand() * 0.4), 0.22, 1.3, { x: 5.2 + (i % 4) * 0.46, y: 0.22 + Math.floor(i / 4) * 0.4, z: -1, rx: Math.PI / 2 }, 7)
}
/** A camper van with its awning out. */
const camper = (colour: Colour): Draw => b => {
  b.box(colour, 5, 0.95, 2.2, { y: 0.45 }).box(CREAM, 5, 0.95, 2.2, { y: 1.4 }).box(CREAM, 4.7, 0.16, 2, { y: 2.35 }).box(GLASS, 5.04, 0.6, 1.9, { y: 1.55 }).box(GLASS, 3.9, 0.6, 2.24, { y: 1.55 }); for (const x of [-1.2, 0.2, 1.5]) b.box(CREAM, 0.16, 0.62, 2.26, { x, y: 1.54 })
  for (const x of [-1.6, 1.6]) for (const z of [-1, 1]) b.cylinder(DARK, 0.42, 0.24, { x, y: 0.42, z: z - 0.12, rx: Math.PI / 2 }, 12).cylinder(CREAM, 0.2, 0.28, { x, y: 0.42, z: z - 0.14, rx: Math.PI / 2 }, 8)
  for (let i = 0; i < 6; i++) b.box(i % 2 ? CREAM : colour, 0.5, 0.06, 2.1, { x: -1.25 + i * 0.5, y: 2.2, z: 2, rx: 0.12 }); for (const x of [-1.4, 1.4]) b.box(STEEL, 0.07, 2.05, 0.07, { x, z: 3 })
  b.box(WOOD, 1.2, 0.08, 0.8, { y: 0.75, z: 2.1 }).box(WOOD, 0.1, 0.75, 0.1, { z: 2.1 }); pair(s => b.box(s < 0 ? CORAL : TEAL, 0.5, 0.5, 0.5, { x: s * 1.05, z: 2.2 })); b.taper(BLUE, 1, 0.5, 0.5, 0.9, 0.4, { x: 1, y: 2.5 }).box(CORAL, 1.8, 0.12, 0.5, { x: -1, y: 2.52 })
}
const tents: Draw = (b, _, { rand }) => {
  for (const [x, z, c, a] of [[-2.7, 0, 0xd98f4a, 0.3], [2.6, 0.5, 0x4f8f8a, -0.25]] as const) { b.gable(c, shade(c, 0.7), 4, 2.3, 3.6, { x, z, ry: Math.PI / 2 + a }).box(CREAM, 0.12, 0.1, 4.2, { x, y: 2.26, z, ry: a }) }
  for (let i = 0; i < 8; i++) b.blob(0x7d7872, 0.24, { x: Math.cos(i * 0.8) * 0.8, y: 0.1, z: 3.4 + Math.sin(i * 0.8) * 0.8 }, 0); b.cone(0xff9d2e, 0.4, 0.9, { y: 0.1, z: 3.4 }, 6).cone(0xffe08a, 0.22, 0.6, { y: 0.2, z: 3.4 }, 6)
  for (const x of [-1.9, 1.9]) b.cylinder(WOOD, 0.26, 1.7, { x: x - 0.4, y: 0.26, z: 3.6 + rand() * 0.3, rz: AXLE, ry: x * 0.3 }, 8)
}
const icecream: Draw = b => { const t = TRAFFIC[2]; b.box(CREAM, 0.1, 0.1, 0.1); const o = b.offset; b.offset = { ...o, ry: (o?.ry ?? 0) + Math.PI / 2 }; t.build(b, t.colours[0]); pair(s => { for (const z of [-0.3, 0.3]) b.cylinder(DARK, 0.42, 0.3, { x: s - 0.15, y: 0.42, z: z * t.length, rz: AXLE }, 10) }); b.offset = o; for (let i = 0; i < 5; i++) b.box(i % 2 ? CREAM : CORAL, 0.6, 0.06, 1.2, { x: (i - 2) * 0.6, y: 2.3, z: 1.6, rx: 0.2 }) }
const huts: Draw = (b, _, { pick }) => [-6, -3, 0, 3, 6].forEach((x, i) => {
  const c = [CORAL, 0x7ccbd6, YELLOW, 0x8fd19e, 0xb79ae0][i]
  b.box(DARKWOOD, 2.5, 0.35, 3.6, { x, z: 0.3 }).box(c, 2.3, 2, 2.7, { x, y: 0.35 }).gable(shade(c, 0.75), CREAM, 3.3, 1.1, 2.8, { x, y: 2.35, ry: Math.PI / 2 })
  for (let k = 0; k < 4; k++) b.box(CREAM, 0.12, 2, 0.06, { x: x - 0.9 + k * 0.6, y: 0.35, z: 1.36 }); b.box(pick([CREAM, BLUE, RED]), 1, 1.7, 0.1, { x, y: 0.35, z: 1.4 }).box(CREAM, 0.12, 0.1, 3.3, { x, y: 3.42 })
})
const deckchairs: Draw = (b, _, { pick }) => {
  b.box(CREAM, 0.1, 2.9, 0.1).cone(CORAL, 2, 0.8, { y: 2.6 }, 10).cone(CREAM, 1.35, 0.55, { y: 2.88 }, 10).cone(CORAL, 0.7, 0.32, { y: 3.12 }, 10)
  for (const [x, z, a] of [[-1.6, 0.8, 0.3], [1.5, 1, -0.3], [-2.6, -1.4, 0.8]]) { const c = pick([BLUE, TEAL, YELLOW, RED]); for (let k = 0; k < 4; k++) b.box(k % 2 ? CREAM : c, 0.24, 0.07, 1.6, { x: x + (k - 1.5) * 0.24 * Math.cos(a), y: 0.62, z: z - (k - 1.5) * 0.24 * Math.sin(a), ry: a, rx: 0.55 }); b.box(WOOD, 1.1, 0.08, 1.2, { x, y: 0.25, z, ry: a, rx: -0.5 }) }
  b.quad(BLUE, 1.2, 2.2, 2.7, -1.2, 0.05, 0.4).quad(CREAM, 0.3, 2.2, 2.7, -1.2, 0.06, 0.4).blob(RED, 0.35, { x: 0.9, y: 0.35, z: 2.6 }, 1).box(YELLOW, 0.5, 0.4, 0.4, { x: -0.6, z: 1.6 })
}
const castle: Draw = b => { // somebody has been here all day
  const c = 0xd9b870
  b.cylinder(shade(c, 0.94), 3.2, 0.25, {}, 18, 3).cylinder(0x6fb8c4, 2.7, 0.04, { y: 0.25 }, 18).cylinder(c, 2.1, 0.5, { y: 0.1 }, 16, 2).box(c, 2.1, 1.3, 2.1, { y: 0.5 })
  for (const x of [-1.1, 1.1]) for (const z of [-1.1, 1.1]) b.cylinder(shade(c, 1.05), 0.55, 1.9, { x, y: 0.4, z }, 10, 0.45).cone(shade(c, 0.88), 0.55, 0.7, { x, y: 2.3, z }, 10)
  b.cylinder(shade(c, 1.08), 0.7, 1.2, { y: 1.8 }, 10, 0.6).cone(shade(c, 0.9), 0.75, 0.8, { y: 3 }, 10).box(WOOD, 0.06, 1.1, 0.06, { y: 3.6 }).box(RED, 0.7, 0.4, 0.05, { x: 0.38, y: 4.2 }).box(WOOD, 0.8, 0.08, 1.5, { y: 0.32, z: 2.3 })
  b.cylinder(CORAL, 0.35, 0.6, { x: 3.6, z: 1.2 }, 12, 0.48).box(BLUE, 0.4, 0.06, 0.5, { x: 3.7, y: 0.1, z: -0.4 }).box(WOOD, 0.08, 0.08, 1.1, { x: 3.7, y: 0.14, z: -1.1 })
}
const donkeys: Draw = b => { [-2.4, 0, 2.4].forEach((x, i) => { beast(b, x, 0, 0.1 - i * 0.15, 0.95, [0x8d8279, 0x6f625a, 0xa39687][i], 0x3b332e, 0.55); b.box([RED, BLUE, YELLOW][i], 0.85, 0.12, 0.8, { x, y: 1.42 }) }); b.cylinder(CREAM, 0.06, 1.8, { x: -4.2 }, 6).box(CREAM, 1.5, 0.8, 0.08, { x: -4.2, y: 1.5, rx: -0.3 }).box(CORAL, 1.1, 0.16, 0.1, { x: -4.2, y: 1.85, z: 0.03, rx: -0.3 }) }
const boat = (hull: Colour): Draw => b => { b.taper(hull, 1.1, 0.7, 3.6, 1.8, 4.2, { rz: 0.12 }).box(shade(hull, 0.55), 1.4, 0.08, 3.4, { y: 0.68, rz: 0.12 }); for (const z of [-0.9, 0.5]) b.box(CUT, 1.7, 0.1, 0.4, { y: 0.74, z, rz: 0.12 }); b.box(WOOD, 0.1, 0.08, 3.2, { x: 0.35, y: 0.86, ry: 0.15 }).cylinder(CORAL, 0.34, 0.6, { x: -1.7, y: 0.34, z: 1.2, rx: 1.2 }, 9).cylinder(CORAL, 0.34, 0.6, { x: -2.1, z: 0.2 }, 9) }
const lifeguard: Draw = b => { for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(CREAM, 0.18, 2.3, 0.18, { x, z }); b.box(CREAM, 2.9, 0.2, 2.9, { y: 2.2 }).box(RED, 2.1, 1.6, 1.9, { y: 2.4, z: -0.2 }).box(DARK, 1.4, 0.8, 0.1, { y: 2.9, z: 0.77 }).box(CREAM, 2.7, 0.2, 2.6, { y: 4 }).box(RED, 2.72, 0.05, 0.6, { y: 4.2 }); for (let i = 0; i < 6; i++) b.box(CREAM, 0.9, 0.08, 0.1, { y: 0.3 + i * 0.35, z: 2.4 - i * 0.16 }); b.cylinder(CREAM, 0.05, 2.4, { x: 1.3, y: 3, z: -1 }, 5).box(YELLOW, 0.9, 0.5, 0.05, { x: 1.75, y: 4.9, z: -1 }).box(RED, 0.9, 0.25, 0.06, { x: 1.75, y: 4.9, z: -1 }) }

const tractor: Draw = b => {
  const colour = 0x3f8f4a, at = (u: number, v: number, y = 0) => ({ x: u, y, z: v })
  pair(s => b.cylinder(DARK, 0.95, 0.45, { ...at(s * 0.95 - 0.22, -1.1, 0.95), rz: AXLE }, 14).cylinder(YELLOW, 0.45, 0.5, { ...at(s * 0.95 - 0.25, -1.1, 0.95), rz: AXLE }, 10).cylinder(DARK, 0.5, 0.35, { ...at(s * 0.82 - 0.17, 1.5, 0.5), rz: AXLE }, 12).box(colour, 0.5, 0.12, 1.5, at(s * 0.95, -1.05, 1.92)))
  b.box(shade(colour, 0.6), 1, 0.5, 3.8, at(0, 0.1, 0.6)).box(colour, 1.05, 0.85, 1.9, at(0, 1.15, 1)).box(shade(colour, 1.15), 0.7, 0.06, 1.6, at(0, 1.15, 1.85)).cylinder(DARK, 0.09, 0.9, at(0.3, 1.5, 1.85), 6).box(0x9fd0d8, 1.4, 1.1, 1.4, at(0, -0.6, 1.4)).box(colour, 1.6, 0.14, 1.6, at(0, -0.6, 2.5))
  b.box(RED, 2, 0.8, 3, at(0, -4.4, 0.7)).box(0x5a3d28, 1.8, 0.1, 2.8, at(0, -4.4, 1.45)).blob(0x5a3d28, 0.9, { ...at(0, -4.5, 1.4), sy: 0.6, sz: 1.3 }, 1); pair(s => b.cylinder(DARK, 0.5, 0.3, { ...at(s * 1.1 - 0.15, -4.6, 0.5), rz: AXLE }, 12))
}
const barn: Draw = (b, _, { rand }) => {
  const red = 0xa8372c, roof = 0x6d6670
  b.box(red, 11, 3.8, 8).gable(roof, red, 11.8, 3.2, 9.2, { y: 3.8 }); roofs(b, roof, 11.8, 3.8, 3.2, 9.2, rand, false); b.box(shade(roof, 0.7), 11.9, 0.2, 0.4, { y: 6.96 })
  b.box(shade(red, 0.7), 3.2, 3, 0.12, { z: 4.05 }); for (const a of [-0.75, 0.75]) b.box(CREAM, 4, 0.2, 0.06, { y: 1.4, z: 4.13, rz: a }); b.box(CREAM, 11.1, 0.25, 0.1, { y: 3.4, z: 4.02 })
  b.cylinder(0xc9c4b8, 2, 7.4, { x: 8, z: -1 }, 16); for (let i = 1; i < 5; i++) b.cylinder(shade(0xc9c4b8, 0.82), 2.05, 0.14, { x: 8, y: i * 1.5, z: -1 }, 16); b.blob(0xb4b6ba, 2, { x: 8, y: 7.4, z: -1, sy: 0.55 }, 2)
  bale(b, -6.4, 4.6, 0.3); bale(b, -6.8, 2.6, 1.2)
}
const cows: Draw = (b, _, { rand }) => { fence(b, -5, 4, 5, 4); [[-3, 1], [0.6, 2], [3, -1], [-1.4, -2.4]].forEach(([x, z], i) => cow(b, x, z, rand() * 6, [0xf0e8d8, 0x6b4632, 0x3b3330, 0xf0e8d8][i])) }
const flock: Draw = (b, _, { rand }) => { fence(b, -4.6, 3.6, 4.6, 3.6); for (let i = 0; i < 7; i++) sheep(b, -3.4 + (i % 4) * 2.2 + rand(), -2.6 + Math.floor(i / 4) * 3 + rand(), rand() * 6, 0.9 + rand() * 0.25) }
const pigs: Draw = (b, _, { rand }) => {
  b.poly(0x4a3424, blot(4, 13, rand, 0.3), { y: 0.05 }).poly(0x3a281c, blot(2.4, 11, rand, 0.3), { y: 0.06 })
  for (const [x, z, a] of [[-1.6, 0.4, 0.4], [1.4, 1.2, 2], [0.4, -1.8, 4], [2.6, -1.4, 5.2]]) b.blob(0xe8a59a, 0.62, { x, y: 0.55, z, sz: 1.5, ry: a }, 1).blob(0xe8a59a, 0.36, { x: x + Math.sin(a) * 0.95, y: 0.62, z: z + Math.cos(a) * 0.95 }, 1).box(0xc97f74, 0.28, 0.2, 0.16, { x: x + Math.sin(a) * 1.3, y: 0.5, z: z + Math.cos(a) * 1.3, ry: a }).blob(0x4a3424, 0.5, { x, y: 0.34, z, sz: 1.6, sy: 0.6, ry: a }, 1)
  b.gable(0x8b8076, 0x7d7872, 2.6, 1.3, 2.4, { x: -2.8, z: -2.6 })
}
const bales: Draw = (b, _, { rand }) => { for (const [x, z] of [[-2, 0], [0, 0.2], [2, -0.1], [-1, -2], [1.2, -1.9]]) bale(b, x, z, rand() * 0.3); b.cylinder(STRAW, 0.8, 1.3, { x: -1.6, y: 2.1, z: 0.1, rz: AXLE }, 12) }
const scarecrow: Draw = (b, _, { rand }) => { b.box(DARKWOOD, 0.14, 2.6, 0.14).box(DARKWOOD, 2.4, 0.12, 0.12, { y: 1.8 }).taper(BLUE, 0.9, 1, 0.5, 0.7, 0.4, { y: 1 }).box(BLUE, 1.9, 0.3, 0.3, { y: 1.7 }).blob(0xe8c890, 0.34, { y: 2.45 }, 1).cylinder(0x9a6a44, 0.6, 0.06, { y: 2.65 }, 10).cylinder(0x9a6a44, 0.34, 0.4, { y: 2.68 }, 10, 0.26); for (let i = 0; i < 24; i++) b.blob(shade(0x6f9a4c, 0.8 + rand() * 0.4), 0.3, { x: -2.6 + (i % 6) * 1.05, y: 0.18, z: -2 + Math.floor(i / 6) * 1.4 }, 0) }

const snowmen: Draw = b => { ([[-1.9, 0.8, RED], [0, 1, TEAL], [1.8, 0.65, YELLOW]] as const).forEach(([x, k, c]) => { b.blob(SNOW, k, { x, y: k * 0.7 }, 2).blob(SNOW, k * 0.72, { x, y: k * 1.9 }, 2).cylinder(c, k * 0.62, k * 0.24, { x, y: k * 2.35 }, 10).blob(0xffffff, k * 0.5, { x, y: k * 2.9 }, 2).cylinder(DARK, k * 0.6, 0.08, { x, y: k * 3.2 }, 12).cylinder(DARK, k * 0.38, k * 0.5, { x, y: k * 3.2 }, 12).cone(0xff8a2a, k * 0.1, k * 0.6, { x, y: k * 2.9, z: k * 0.4, rx: Math.PI / 2 }, 6); pair(s => b.box(DARKWOOD, k * 1.3, 0.08, 0.08, { x: x + s * k * 1.1, y: k * 2, rz: s * 0.4 })) }) }
const igloo: Draw = (b, _, { rand }) => { const r = 2.5; b.blob(SNOW, r, { sy: 0.8 }, 2).box(0xe2eaf8, r * 0.8, r * 0.42, r * 0.9, { z: r * 1.1 }).box(DARK, r * 0.45, r * 0.3, 0.06, { z: r * 1.56 }); for (let i = 0; i < 14; i++) { const a = rand() * 6.28, e = 0.4 + rand() * 0.9; b.box(0xc9d5ec, 0.9, 0.05, 0.5, { x: Math.cos(a) * Math.cos(e) * r, y: Math.sin(e) * r * 0.8, z: Math.sin(a) * Math.cos(e) * r, ry: -a + Math.PI / 2, rx: Math.PI / 2 - e }) } }
const xmas: Draw = (b, g) => { conifer(b, 0x2f6b45, 1.9, 0, 0, true); for (let i = 0; i < 26; i++) { const t = i / 26, a = i * 2.4, r = 3.5 * (1 - t) + 0.3; g.blob([0xffd27a, 0xff6a5a, 0x7fd4ff, 0x9fe08a][i % 4], 0.2, { x: Math.cos(a) * r, y: 1.8 + t * 6.4, z: Math.sin(a) * r }, 0) } g.blob(YELLOW, 0.45, { y: 9 }, 0); for (const [x, z, c] of [[1.8, 2.6, RED], [-1.6, 2.8, TEAL], [0.3, 3.3, YELLOW]] as const) b.box(c, 0.9, 0.7, 0.9, { x, z, ry: x }).box(CREAM, 0.94, 0.72, 0.18, { x, z, ry: x }) }
const skis: Draw = b => { b.box(WOOD, 4, 0.14, 0.14, { y: 1.2 }); pair(s => b.box(WOOD, 0.16, 1.3, 0.16, { x: s * 1.9 })); [RED, BLUE, YELLOW, TEAL, CORAL, CREAM].forEach((c, i) => pair(s => b.box(c, 0.14, 2.5, 0.06, { x: -1.5 + i * 0.6 + s * 0.1, y: 0, z: 0.25, rx: -0.2 }))); b.box(RED, 0.8, 0.12, 2.2, { x: 3.2, y: 0.3, z: 1, ry: 0.5 }).box(DARKWOOD, 0.08, 0.3, 2.4, { x: 2.9, z: 1, ry: 0.5 }).box(DARKWOOD, 0.08, 0.3, 2.4, { x: 3.5, z: 1, ry: 0.5 }) }

/** Rows of people under a roof, facing +z. */
const stand = (colour: Colour): Draw => (b, _, { rand, pick }) => {
  for (let r = 0; r < 6; r++) {
    b.box(r % 2 ? 0xb9b4aa : 0xc7c2b7, 15, 0.55 + r * 0.55, 1.05, { z: 2.6 - r * 1.05 })
    for (let k = 0; k < 17; k++) if (rand() < 0.82) { const x = -6.9 + k * 0.86, y = 0.55 + r * 0.55, z = 2.6 - r * 1.05; b.box(pick([CORAL, 0x3f7fd0, YELLOW, 0x37b78c, CREAM, 0x8d5bd1, 0x5a6470, 0xf27fb2]), 0.5, 0.75, 0.4, { x, y, z }).blob(pick([0xf0c9a4, 0xc98f62, 0x8a5a3c, 0x5b3b29]), 0.22, { x, y: y + 0.95, z }, 0) }
  }
  b.box(colour, 15.3, 5, 0.3, { z: -3.4 }); for (const x of [-7.4, 7.4]) b.box(colour, 0.3, 3.8, 6, { x, z: -0.4 }); for (const x of [-7.2, -2.4, 2.4, 7.2]) b.box(CREAM, 0.2, 5.6, 0.2, { x, z: -2.9 })
  b.box(CREAM, 15.8, 0.2, 3.4, { y: 5.5, z: -2.3, rx: -0.1 }); for (let i = 0; i < 10; i++) b.box(i % 2 ? CREAM : colour, 1.58, 0.06, 3.4, { x: -7.1 + i * 1.58, y: 5.72, z: -2.3, rx: -0.1 })
  b.box(colour, 15.2, 0.9, 0.16, { z: 3.3 })
}
/** Where a rally car gets put back together. */
const service = (colour: Colour): Draw => b => {
  for (const x of [-3, 3]) for (const z of [-2, 2]) b.box(CREAM, 0.14, 2.7, 0.14, { x, z }); b.taper(colour, 6.6, 1.2, 4.6, 0.4, 0.4, { y: 2.6 }).box(CREAM, 6.7, 0.3, 4.7, { y: 2.45 })
  const t = TRAFFIC[0]; t.build(b, 0xf2b84a); for (const z of [-1.2, 1.2]) pair(s => b.box(STEEL, 0.3, 0.4, 0.3, { x: s * 0.8, z }))
  b.box(RED, 1.2, 1.2, 0.7, { x: -4.2, z: 0.4 }).box(CREAM, 0.9, 0.06, 0.72, { x: -4.2, y: 0.8, z: 0.42 }); for (let i = 0; i < 4; i++) b.cylinder(DARK, 0.42, 0.26, { x: 4.4, y: i * 0.27, z: 0.8 }, 12).cylinder(DARK, 0.42, 0.26, { x: 4.6, y: i * 0.27 * (i < 2 ? 1 : 0), z: -0.4 }, 12)
}
const burgers: Draw = b => { b.box(CREAM, 4.4, 2.2, 2.2, { y: 0.4 }).box(RED, 4.44, 0.5, 2.24, { y: 0.4 }).box(DARK, 2.8, 0.9, 0.1, { y: 1.3, z: 1.1 }); for (let i = 0; i < 6; i++) b.box(i % 2 ? CREAM : RED, 0.55, 0.06, 1.3, { x: -1.4 + i * 0.55, y: 2.4, z: 1.6, rx: 0.2 }); b.cylinder(0xd9964a, 0.9, 0.3, { y: 2.6 }, 14).cylinder(0x6f9a4c, 0.98, 0.12, { y: 2.9 }, 12).cylinder(0x5a3524, 0.92, 0.24, { y: 3.02 }, 14).cylinder(YELLOW, 0.96, 0.08, { y: 3.26 }, 4).blob(0xd9964a, 0.92, { y: 3.32, sy: 0.6 }, 2); pair(s => b.cylinder(DARK, 0.4, 0.2, { x: s * 1.2, y: 0.4, z: 0.95, rx: Math.PI / 2 }, 10)) }
/** Four lamps on a mast, leaning over the road. */
const floodlight: Draw = (b, g) => { b.cylinder(0x3b4048, 0.34, 0.6, {}, 8).cylinder(0x5a616c, 0.17, 8.4, { y: 0.5 }, 7, 0.12).box(0x3b4048, 2.6, 1.7, 0.3, { y: 8.4, z: 0.3, rx: 0.5 }); for (const x of [-0.65, 0.65]) for (const y of [8.7, 9.45]) g.box(0xf7f0d8, 1, 0.6, 0.1, { x, y, z: 0.62 - (y - 8.7) * -0.5, rx: 0.5 }) }

const terraced: Draw = (b, g, kit) => terrace(b, g, kit, 15)
const phonebox: Draw = b => { b.box(RED, 1.05, 2.5, 1.05).box(CREAM, 1.1, 0.26, 1.1, { y: 2.1 }).box(shade(RED, 1.1), 1.2, 0.16, 1.2, { y: 2.5 }).box(0x9fc4cc, 1.09, 1.5, 0.7, { y: 0.45 }).box(WOOD, 2.2, 0.12, 0.6, { x: 2.6, y: 0.5 }).box(WOOD, 2.2, 0.5, 0.1, { x: 2.6, y: 0.65, z: -0.3 }); pair(s => b.box(DARK, 0.1, 0.5, 0.5, { x: 2.6 + s * 0.9 })) }
const pub: Draw = (b, g, { rand }) => {
  const beam = 0x4a382c
  b.box(0xf0e6d2, 11, 3.6, 6.4).gable(0x7a4a3a, 0xf0e6d2, 12, 2.8, 7.8, { y: 3.6 }); roofs(b, 0x7a4a3a, 12, 3.6, 2.8, 7.8, rand, false); for (let x = -5.5; x <= 5.5; x += 1.83) b.box(beam, 0.2, 3.6, 6.6, { x }); b.box(beam, 11.1, 0.2, 6.6, { y: 1.8 }).box(0x3f5f4a, 1.4, 2.2, 0.16, { z: 3.3 }); for (const x of [-3.7, 3.7]) g.box(GLASS, 1.4, 1.1, 0.16, { x, y: 1.9, z: 3.3 })
  b.cylinder(DARKWOOD, 0.14, 3.8, { x: 6.6, z: 4 }, 7).box(GREEN, 0.12, 1.4, 1.4, { x: 6.6, y: 3.2, z: 4.8 }).blob(YELLOW, 0.4, { x: 6.6, y: 3.9, z: 4.8, sx: 0.3 }, 1); for (const x of [-3.6, 2.6]) { b.box(WOOD, 1.7, 0.12, 0.9, { x, y: 0.8, z: 5.2 }); pair(s => b.box(WOOD, 1.7, 0.1, 0.35, { x, y: 0.45, z: 5.2 + s * 0.8 })); b.cylinder(CREAM, 0.06, 2.3, { x, z: 5.2 }, 5).cone(TEAL, 1.4, 0.6, { x, y: 2.1, z: 5.2 }, 8) }
}
/** The one with the domes on. Nobody has ever left it with a parcel. */
export const casino: Draw = (b, g) => {
  const wall = 0xf1e3c4, copper = 0x5fa08e, gold = 0xe0b04a
  b.box(shade(wall, 0.85), 25, 0.5, 15).box(wall, 23, 6, 11, { y: 0.4 }).box(shade(wall, 1.06), 23.6, 0.5, 11.6, { y: 6.2 }).box(copper, 21, 0.5, 9, { y: 6.6 }).box(wall, 8, 7.6, 12.4, { y: 0.4 }).box(shade(wall, 1.06), 8.6, 0.5, 13, { y: 7.8 })
  b.cylinder(wall, 3, 1.6, { y: 8.2 }, 18).blob(copper, 3.1, { y: 9.8, sy: 0.9 }, 2).cylinder(gold, 0.3, 1.2, { y: 12.4 }, 8).blob(gold, 0.4, { y: 13.6 }, 1)
  for (const x of [-9.6, 9.6]) b.box(wall, 4, 9, 4, { x, y: 0.4, z: 4 }).box(shade(wall, 1.06), 4.5, 0.4, 4.5, { x, y: 9.4, z: 4 }).blob(copper, 2, { x, y: 9.8, z: 4, sy: 1.15 }, 2).cylinder(gold, 0.16, 1.2, { x, y: 12, z: 4 }, 6)
  for (const z of [-5.55, 5.55]) for (const x of [-6.4, -4.9, 4.9, 6.4]) g.box(0xc9a24a, 0.9, 2, 0.14, { x, y: 1, z }).box(0xc9a24a, 0.9, 1.4, 0.14, { x, y: 4, z }); for (const x of [-2.2, 0, 2.2]) g.box(0xc9a24a, 1.3, 4.4, 0.14, { x, y: 1, z: 6.24 }); for (const x of [-9.6, 9.6]) g.box(0xc9a24a, 1.4, 4.6, 0.14, { x, y: 2.4, z: 6.04 })
  for (const x of [-3.4, -1.1, 1.1, 3.4]) b.cylinder(shade(wall, 1.08), 0.26, 5, { x, y: 0.4, z: 6.9 }, 9); b.box(shade(wall, 1.06), 8, 0.6, 1.8, { y: 5.4, z: 6.9 }).box(RED, 2.4, 0.06, 5, { y: 0.5, z: 8.6 })
  b.cylinder(shade(wall, 0.9), 2.6, 0.5, { z: 11.4 }, 18).cylinder(0x6fb8c4, 2.3, 0.05, { y: 0.48, z: 11.4 }, 18).cylinder(wall, 0.4, 1.4, { z: 11.4 }, 9).cylinder(wall, 1, 0.16, { y: 1.4, z: 11.4 }, 12)
}

/** What stands beside the road, in order and then round again: how much room it needs (m), and how to draw it. */
export const PROPS: Record<Look, [room: number, draw: Draw][]> = {
  forest: [[3.6, tents], [6.4, cabin(0x5b4636)], [4.4, (b, _, k) => logs(b, 0, 0, 7, 5, 4, 0.42, k.rand)], [3.4, camper(CORAL)], [4.2, (b, _, k) => logs(b, 0, 0, 6, 4, 3, 0.5, k.rand)], [3.4, camper(0x7ccbd6)]],
  beach: [[7.6, huts], [3.3, deckchairs], [3.8, castle], [3.4, icecream], [4.6, donkeys], [3, deckchairs], [2.8, lifeguard], [2.6, boat(BLUE)], [3.3, deckchairs], [2.6, boat(RED)]],
  farm: [[5, tractor], [4.6, cows], [3.2, bales], [8.4, barn], [4.4, flock], [4, pigs], [3, scarecrow], [3.4, camper(YELLOW)]],
  winter: [[6.4, cabin(0x7a3a30, true)], [3, snowmen], [3.8, igloo], [4, xmas], [3.4, skis], [4.4, (b, _, k) => logs(b, 0, 0, 7, 4, 3, 0.42, k.rand)], [6.4, cabin(0x3f5f6a, true)]],
  circuit: [[8, stand(CORAL)], [1.4, floodlight], [4.8, service(BLUE)], [3, burgers], [1.4, floodlight], [8, stand(TEAL)], [4.8, service(YELLOW)], [1.4, floodlight], [3.4, camper(CORAL)]],
  town: [],
  village: [[8.4, terraced], [2.4, phonebox], [7, pub], [8.4, terraced], [3.4, icecream]],
}

/** Trees, rocks and tufts for the space in between. `room` is how far it is from the road (m). */
export function scatter(kit: Kit, look: Look, x: number, z: number, room: number) {
  const { solid, ground, rand, pick } = kit, b = solid.put({ x, z }), clump = Math.sin(x * 0.045 + 2) + Math.sin(z * 0.06 - x * 0.02) + rand() * 1.6 - 0.4, what = rand()
  switch (look) {
    case 'forest':
      if (clump > 0.2 && room > 2.4) { if (what < 0.8) conifer(b, pick([0x3f6b45, 0x4a7549, 0x567f4a, 0x37604a]), 0.8 + rand() * 0.55); else if (what < 0.94) tree(kit, x, z, 1.4 + rand() * 0.8); else { b.cylinder(WOOD, 0.5, 0.6, {}, 9, 0.42).cylinder(CUT, 0.36, 0.03, { y: 0.6 }, 9) } }
      else if (what < 0.25) rock(b, 0.4 + rand() * 0.8, rand); else if (what < 0.6) for (let i = 0; i < 4; i++) b.blob(shade(0x5f7a3c, 0.8 + rand() * 0.4), 0.3 + rand() * 0.3, { x: (rand() - 0.5) * 3, y: 0.15, z: (rand() - 0.5) * 3, sy: 0.7 }, 0)
      break
    case 'winter':
      if (clump > 0.5 && room > 2.4) conifer(b, pick([0x3f6b5a, 0x47705a, 0x37604f]), 0.8 + rand() * 0.6, 0, 0, true)
      else if (what < 0.14) { rock(b, 0.5 + rand() * 0.8, rand, 0x8d93a5); b.blob(SNOW, 0.6, { y: 0.55, sy: 0.4 }, 0) } else if (what < 0.5) b.blob(SNOW, 0.8 + rand() * 1.4, { sy: 0.22, ry: rand() * 6 }, 1)
      break
    case 'beach': {
      if (room > 26 && clump > 0.9) { for (let i = 0; i < 9; i++) b.cone(shade(0x9aa35a, 0.8 + rand() * 0.4), 0.13, 0.9 + rand() * 0.7, { x: (rand() - 0.5) * 3, z: (rand() - 0.5) * 3, rx: (rand() - 0.5) * 0.6 }, 3); b.blob(0xe2ca92, 2 + rand() * 1.5, { sy: 0.18 }, 1) }
      else if (what < 0.12) rock(b, 0.4 + rand() * 0.8, rand, 0xb3a48e); else if (what < 0.3) for (let i = 0; i < 3; i++) b.blob(pick([0xf6e9d8, 0xf0b8a8, 0xe8d0b0]), 0.14, { x: (rand() - 0.5) * 4, y: 0.06, z: (rand() - 0.5) * 4, sy: 0.6 }, 0)
      else if (what < 0.42) { b.cylinder(CREAM, 0.05, 2.3, {}, 5).cone(pick([CORAL, BLUE, YELLOW, TEAL]), 1.5, 0.6, { y: 2 }, 9); ground.at(x, z).quad(pick([RED, BLUE, 0x8fd19e, CREAM]), 1.1, 2, 1.6, 0.4, 0.034, rand()) } else if (what < 0.44) palm(kit, x, z)
      break
    }
    case 'farm':
      if (room > 2.6 && clump > 1.15 && what < 0.5) tree(kit, x, z, 1.3 + rand() * 0.9); else if (what > 0.94) bale(b, 0, 0, rand() * 6); else if (what > 0.85) for (let i = 0; i < 3; i++) b.blob(shade(0x6f8a44, 0.8 + rand() * 0.4), 0.35, { x: (rand() - 0.5) * 3, y: 0.15, z: (rand() - 0.5) * 3, sy: 0.7 }, 0)
      break
    case 'circuit':
      if (room > 9 && clump > 0.9) tree(kit, x, z, 1.4 + rand() * 0.9); else if (room > 7 && what < 0.1) { const t = TRAFFIC[0]; b.offset = { x, z, ry: Math.round(rand() * 2) * Math.PI / 2 }; t.build(b, pick(t.colours)); pair(s => { for (const w of [-0.3, 0.3]) b.cylinder(DARK, 0.42, 0.3, { x: s - 0.15, y: 0.42, z: w * t.length, rz: AXLE }, 9) }) }
      break
    case 'village':
      if (room > 2.6 && clump > 0.7 && what < 0.7) tree(kit, x, z, 1.3 + rand() * 0.9); else if (what > 0.9) for (let i = 0; i < 6; i++) ground.at(x, z).disc(pick([0xf2c14e, 0xe8728f, 0xf4ead6, 0x9a7ad0]), 0.16, (rand() - 0.5) * 4, (rand() - 0.5) * 4, 0.034, 5)
      break
  }
}

const CELL = 24, FIELD = 48
/** The colours of the fields, and how far apart their furrows are (m). */
const FIELDS: [colour: number, furrow: number, gap: number][] = [[0x7d9450, 0, 0], [0xc9a95a, 0xbb9a4c, 1.8], [0x7a5a40, 0x694b35, 1.5], [0x8aa354, 0x6f8a44, 2.2], [0x748b4b, 0, 0], [0xb7a35a, 0xa8924c, 2.6]]
const field = (x: number, z: number) => FIELDS[Math.abs(Math.floor(x / FIELD) * 5 + Math.floor(z / FIELD) * 3) % FIELDS.length]
/** The ground itself: grass, sand or snow, in uneven patches, with fields on a farm and stripes on a circuit. */
export function* land(kit: Kit, track: Track, look: (x: number, z: number) => Look, clear: (x: number, z: number) => boolean): Generator<void> {
  const { ground, solid, rand, pick } = kit, { points, def } = track, xs = points.map(p => p.x), zs = points.map(p => p.z), OUT = 84
  const wet = def.water ? [def.water] : []
  for (let x = Math.floor((Math.min(...xs) - OUT) / CELL) * CELL; x < Math.max(...xs) + OUT; x += CELL) for (let z = Math.floor((Math.min(...zs) - OUT) / CELL) * CELL; z < Math.max(...zs) + OUT; z += CELL) {
    yield
    const cx = x + CELL / 2, cz = z + CELL / 2, kind = look(cx, cz), { ground: base, patches } = LAND[kind], g = ground.at(cx, cz)
    if (inside(wet, cx, cz + CELL / 2)) { g.quad(base, CELL, Math.max(0, wet[0][1] - z), 0, (z + wet[0][1]) / 2 - cz, 0); continue }
    const [colour, furrow, gap] = kind === 'farm' ? field(cx, cz) : [base, 0, 0]
    g.quad(colour, CELL, CELL, 0, 0, 0)
    if (gap) { const along = Math.floor(cx / FIELD) % 2 === 0; for (let o = -CELL / 2 + gap / 2; o < CELL / 2; o += gap) g.quad(shade(furrow, 0.94 + rand() * 0.12), along ? CELL : gap * 0.45, along ? gap * 0.45 : CELL, along ? 0 : o, along ? o : 0, 0.008) }
    else if (kind === 'circuit') for (let o = -CELL / 2 + 3; o < CELL / 2; o += 12) g.quad(patches[0], 6, CELL, o, 0, 0.006)
    else for (let i = 0; i < 5; i++) { const s = kind === 'winter' || kind === 'beach' ? 0.5 : 1; g.poly(shade(pick(patches), 0.97 + rand() * 0.06), blot(2 + rand() * 5, 11, rand, 0.4).map(([u, v]): [number, number] => [u, v * s]), { x: (rand() - 0.5) * CELL, y: 0.004 + i * 0.002 + rand() * 0.0015, z: (rand() - 0.5) * CELL }) }
    if (kind === 'farm') for (const [px, pz, w, d] of [[x, cz, 0.9, 6], [cx, z, 6, 0.9]]) { // a hedge round each field
      if (mod(px === x ? x : z, FIELD) > 1) continue
      for (let o = -9; o <= 9; o += 6) { const u = px + (px === x ? 0 : o), v = pz + (px === x ? o : 0); if (track.room(u, v) > 5.2 && clear(u, v) && rand() < 0.9) solid.at(u, v).box(shade(0x5f7440, 0.84 + rand() * 0.3), w, 1 + rand() * 0.4, d + 0.1) }
    }
  }
}
const mod = (a: number, b: number) => ((a % b) + b) % b
