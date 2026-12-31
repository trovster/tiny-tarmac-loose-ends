import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three'
import { shade } from '../Shapes'
import type { Batch, Colour } from '../Shapes'

// The water from Tiny Tarmac 2 and 3. The same in Loose Ends and Beyond the Map.

/** Water by depth: at the edge, further in, and down the middle. */
export const SHALLOW = 0x5fa9ae, MIDDLE = 0x3f8e9c, DEEP = 0x2f7788
const UP = new Vector3(0, 1, 0), m = new Matrix4(), p = new Vector3(), q = new Quaternion(), s = new Vector3()

/** Glints on the water. Each grows, drifts a few metres downstream and fades, over and over. */
export class Glints {
  readonly mesh: InstancedMesh
  private list: { x: number; z: number; yaw: number; wide: number; long: number; pace: number; from: number }[]
  private y: number
  constructor(spots: readonly { x: number; z: number; yaw: number }[], y: number, rand: () => number) {
    this.y = y; this.list = spots.map(o => ({ ...o, wide: 0.1 + rand() * 0.09, long: 1 + rand() * 2.6, pace: 0.22 + rand() * 0.16, from: rand() }))
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshLambertMaterial(), Math.max(1, spots.length)); this.mesh.count = spots.length
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.list.forEach((_, i) => this.mesh.setColorAt(i, new Color(rand() < 0.4 ? 0xe4f6f4 : 0x9fd6d8)))
    this.update(0)
  }
  update(time: number) {
    this.list.forEach((o, i) => {
      const t = (time * o.pace + o.from) % 1, on = (t - 0.5) * 11
      this.mesh.setMatrixAt(i, m.compose(p.set(o.x + Math.sin(o.yaw) * on, this.y, o.z + Math.cos(o.yaw) * on), q.setFromAxisAngle(UP, o.yaw), s.set(o.wide, 1, o.long * Math.sin(Math.PI * t))))
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
/** What lies along the water's edge: a stone, or a clump of reeds. */
export function edging(b: Batch, rock: Colour, rand: () => number) {
  if (rand() < 0.45) { const size = 0.2 + rand() ** 2 * 0.8; b.blob(shade(rock, 0.8 + rand() * 0.4), size, { y: size * 0.3, sy: 0.7, ry: rand() * 6 }, 0); return }
  const n = 7 + Math.floor(rand() * 5), h = 0.5 + rand() * 0.5, c = shade(0x7f9a4c, 0.8 + rand() * 0.4)
  for (let i = 0; i < n; i++) { const a = i / n * 6.28 + rand(); b.cone(shade(c, 0.8 + rand() * 0.4), 0.075, h, { x: Math.sin(a) * 0.1, z: Math.cos(a) * 0.1, ry: a, rx: 0.5 + rand() * 0.55 }, 3) }
}
