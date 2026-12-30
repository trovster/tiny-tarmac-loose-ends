import { CanvasTexture, Mesh, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import type { Group, Material, MeshBasicMaterial } from 'three'
import { seeded } from '../Shapes'
import type { Batch, Grid } from '../Shapes'
import type { Area } from '../game/Tracks'

export type Pick = <T>(list: readonly T[]) => T
/** What everything is built from: flat things on the ground, solid things, leaves, and glass, which lights up at night. */
export interface Kit { ground: Grid; solid: Grid; leaves: Grid; glass: Grid; rand: () => number; pick: Pick }
export interface Truck { x: number; z: number; yaw: number }
/** Something with a face, drawn round its own middle. */
export type Draw = (b: Batch, glass: Batch, kit: Kit) => void
export const inside = (areas: readonly Area[], x: number, z: number) => areas.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1)
/** A loose ring of corners, for pools, patches and rocks. */
export const blot = (r: number, n: number, rand: () => number, rough = 0.25): [number, number][] => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, d = r * (1 - rough / 2 + rand() * rough); return [Math.cos(a) * d, Math.sin(a) * d] })

/** Worn painted lettering that lies on the ground. */
export function words(text: string, colour: string, width: number, x: number, z: number, ry: number, y = 0.02) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, font = 'italic 900 150px Barlow, sans-serif'
  ctx.font = font
  canvas.width = Math.ceil(ctx.measureText(text).width) + 30; canvas.height = 150
  ctx.font = font; ctx.fillStyle = colour; ctx.textBaseline = 'middle'; ctx.fillText(text, 15, 80)
  ctx.globalCompositeOperation = 'destination-out'
  const rand = seeded(text.length * 97 + 5)
  for (let i = 0; i < canvas.width / 5; i++) ctx.fillRect(rand() * canvas.width, rand() * 150, 3 + rand() * 16, 2 + rand() * 4)
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 4
  const m = new Mesh(new PlaneGeometry(width, width * canvas.height / canvas.width).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map, transparent: true, depthWrite: false, opacity: 0.85 }))
  m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true
  return m
}

export const dispose = (root: Group) => root.traverse(o => {
  const m = o as Mesh
  if (!m.isMesh) return
  m.geometry.dispose()
  for (const x of [m.material].flat() as Material[]) { (x as MeshBasicMaterial).map?.dispose(); x.dispose() }
})
