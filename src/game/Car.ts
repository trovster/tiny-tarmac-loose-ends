import { clamp, wrap } from './Track.ts'
import { SURFACES } from './Tracks.ts'
import type { Surface } from './Tracks.ts'
import type { Track } from './Track.ts'

export interface Drive { steer: number; throttle: number; brake: number; boost: number; handbrake: number }
export const COAST: Drive = { steer: 0, throttle: 0, brake: 0, boost: 0, handbrake: 0 }

/** What every car shares. Oversized for the road, like everything in Tiny Tarmac. */
export const CAR = {
  halfWidth: 1.05, halfLength: 2.25,
  top: 37, // m/s
  accel: 17, // m/s² from rest, falling to nothing at top speed
  braking: 32,
  reverse: 8,
  corner: 23, // the most the tyres turn the car (m/s²)
  steer: 2.9, // the most the nose turns (rad/s)
  /** Boost: more push and more speed. A full gauge lasts `lasts` seconds. Going sideways fills it, and `fill` is the most of it that one second can. */
  boost: { push: 15, top: 1.22, lasts: 2, fill: 0.42 },
  /** Sideways starts here, and is as sideways as it gets a bit further on (radians). */
  drift: { from: 0.2, full: 0.62 },
  gravity: 23,
}
export type Model = 'crumpet' | 'gunther' | 'wellington' | 'bramble'
export interface CarDef { id: Model; name: string; note: string; colour: number; number: number; top: number; accel: number; corner: number; boost: number }
/** A little better at one thing each, as a share of the standard car. */
export const CARS: CarDef[] = [
  { id: 'wellington', name: 'Wellington', note: 'Sensible, for something with a wing', colour: 0x3f7fd0, number: 55, top: 1, accel: 1, corner: 1, boost: 1 },
  { id: 'crumpet', name: 'Crumpet', note: 'Small, round, best served hot', colour: 0xd8352c, number: 37, top: 0.965, accel: 1.06, corner: 1.06, boost: 1 },
  { id: 'gunther', name: 'Gunther', note: 'Drawn entirely with a ruler', colour: 0xf3ead6, number: 80, top: 1.045, accel: 1, corner: 0.95, boost: 1 },
  { id: 'bramble', name: 'Bramble', note: 'Prickly, with a lot of boost', colour: 0x37b78c, number: 16, top: 1, accel: 0.93, corner: 1, boost: 1.3 },
]

/** What the garage has in stock. Each car comes in one of these. */
export const PAINTS: [name: string, colour: number][] = [
  ['Post box', 0xd8352c], ['Marmalade', 0xf08a2c], ['Custard', 0xffc23d], ['Pistachio', 0x37b78c],
  ['Duck egg', 0x7ccbd6], ['Council blue', 0x3f7fd0], ['Plum', 0x8d5bd1], ['Clotted cream', 0xf3ead6],
]

/** How far sideways a car has to be before its tyres pull as hard as they can (radians). */
export const bend = (loose: number) => 0.03 + 0.4 * loose
/** The fastest the nose turns with the wheel hard over, when that much grip is to be had (rad/s). */
export const turnRate = (speed: number, grip: number, loose: number) => Math.min(CAR.steer * clamp(speed / 5, 0, 1), grip * (1.32 + loose * 0.45) / Math.max(speed, 1))

/**
 * An arcade car. It has a speed, a way it is going and a way it is pointing: the tyres pull the first of those round to the
 * second, but only so hard, so going in too fast runs wide. The looser the surface, the further the tail hangs out, and the
 * handbrake lets it go altogether.
 */
export class Car {
  readonly track: Track
  readonly def: CarDef
  x = 0; z = 0
  /** Where the nose points, and which way the car is going. They differ in a slide. */
  yaw = 0; way = 0
  v = 0
  /** Height of the wheels (m), how fast that is changing, and how long they have been off the ground (s). */
  y = 0; vy = 0; air = 0
  /** On the track: how far round (m) and how far right of the middle (m). */
  s = 0; d = 0
  /** Angle from the road's direction. */
  angle = 0
  curve = 0
  /** How steeply the road climbs, the way the car is pointing. */
  slope = 0
  surface: Surface = 'tarmac'
  steer = 0; throttle = 0
  braking = false; boosting = false
  /** 0 to 1. */
  charge = 0
  /** How hard the tyres are sliding, and how sideways the car is, 0 to 1. The second fills the boost. */
  slide = 0; sideways = 0
  /** Which kerb two of the wheels are on: 1 right, -1 left, 0 neither. */
  kerb = 0
  /** Two wheels off the edge of the road. */
  rough = false
  /** Hardest knock, landing and splash since the game last read them (m/s). */
  hit = 0; landed = 0; splash = 0
  /** Share of the standard power: how rivals are made slower. */
  power = 1

  constructor(track: Track, def: CarDef) { this.track = track; this.def = def }

  reset(s: number, d: number) {
    const p = this.track.beside(s, d)
    Object.assign(this, { x: p.x, z: p.z, y: p.y, vy: 0, air: 0, yaw: p.yaw, way: p.yaw, v: 0, steer: 0, throttle: 0, slide: 0, sideways: 0, hit: 0, landed: 0, splash: 0, braking: false, boosting: false, s: this.track.lap(s) })
    this.settle(); this.surface = this.track.surface(this.s)
  }
  get top() { return CAR.top * this.def.top * this.power }
  /** The most the tyres can turn the car at a place on the track (m/s²). */
  gripAt(s: number) { return CAR.corner * this.def.corner * SURFACES[this.track.surface(s)].grip }
  /** How much of the car reaches out sideways across the road (m). */
  private get reach() { return Math.abs(Math.cos(this.angle)) * CAR.halfWidth + Math.abs(Math.sin(this.angle)) * CAR.halfLength }

  step(dt: number, { steer, throttle, brake, boost, handbrake }: Drive) {
    this.steer = steer; this.throttle = throttle
    const on = SURFACES[this.surface], flying = this.air > 0.05
    this.boosting = boost > 0 && this.charge > 0 && this.v > 2
    if (this.boosting) this.charge = Math.max(0, this.charge - dt / (CAR.boost.lasts * this.def.boost))
    this.braking = brake > 0 && this.v > 0.5

    // Pedals, which only work through the tyres.
    const top = this.top * (this.boosting ? CAR.boost.top : 1) * (this.rough ? 0.8 : 1), bite = 0.45 + 0.55 * on.grip
    if (flying) this.v -= this.v * 0.05 * dt
    else {
      if (brake > 0) this.v = this.v > 0.3 ? Math.max(0, this.v - CAR.braking * bite * brake * dt) : Math.max(-CAR.reverse, this.v - CAR.accel * 0.5 * dt)
      else if ((throttle > 0 || this.boosting) && !handbrake) {
        const push = CAR.accel * bite * this.def.accel * (0.55 + 0.45 * this.power) * throttle * Math.max(0, 1 - (Math.max(0, this.v) / top) ** 2) * 1.3 + (this.boosting ? CAR.boost.push * Math.max(0, 1 - this.v / top) * 2 : 0)
        this.v += (this.v < 0 ? CAR.braking : push) * dt
      } else this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 5 * dt)
      if (handbrake > 0) this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 11 * dt)
      if (this.v > 12 || !throttle) this.v -= this.v * on.drag * dt // mud and water never quite stop a car that is trying
      this.v -= this.slope * 9 * dt
    }
    if (this.v > top) this.v = Math.max(top, this.v - (this.rough ? 18 : 9) * dt)

    // Steering turns the nose. The tyres then turn the car, as hard as they can and no harder.
    const speed = Math.abs(this.v), loose = handbrake > 0 && speed > 6, hold = this.gripAt(this.s), grip = hold * (flying ? 0.06 : 1)
    const slip = wrap(this.yaw - this.way), most = loose ? 1.05 : 0.42 + on.loose * 0.3, turning = -steer * Math.sign(this.v || 1)
    let turn = turning * (loose ? Math.min(CAR.steer, hold * 2.3 / speed) : turnRate(speed, hold, on.loose)) * (flying ? 0.35 : 1)
    if (turn * slip > 0) turn *= Math.max(0, 1 - Math.abs(slip) / most) // the further out the tail, the less it turns
    if (Math.abs(steer) < 0.2 && !flying) turn -= slip * 2.2 * on.loose // let go of the wheel, and the nose comes back into line
    this.yaw = wrap(this.yaw + turn * dt)
    // On tarmac the tyres pull as hard as they can almost at once. Where it's loose, the car has to be sideways first.
    const pull = Math.min(grip * (loose ? 0.75 : 1) * Math.min(1, Math.abs(wrap(this.yaw - this.way)) / bend(on.loose) + 0.04) / Math.max(speed, 1), 9)
    const off = wrap(this.yaw - this.way), fix = clamp(off, -pull * dt, pull * dt)
    this.way = wrap(this.way + fix)
    if (speed < 3) this.way = this.yaw
    if (!flying) this.v -= this.v * Math.sin(off - fix) ** 2 * (1.5 - on.loose) * dt // tyres going sideways slow it down, and less where it's loose
    this.slide = speed < 5 || flying ? 0 : clamp((Math.abs(slip) - 0.16) * 3.4, 0, 1)
    if (loose && !flying) this.slide = Math.max(this.slide, 0.45)
    if (this.braking && speed > 20 && brake > 0.7 && !flying) this.slide = Math.max(this.slide, 0.35)
    this.sideways = speed < 9 || flying || this.v < 0 ? 0 : clamp((Math.abs(slip) - CAR.drift.from) / (CAR.drift.full - CAR.drift.from), 0, 1)
    if (!this.boosting) this.charge = Math.min(1, this.charge + CAR.boost.fill * this.sideways * dt)

    this.x += Math.sin(this.way) * this.v * dt; this.z += Math.cos(this.way) * this.v * dt
    this.settle()
    if (this.track.open) this.stop()
    this.barrier(dt)
    this.fly(dt)

    const before = this.surface
    this.surface = this.track.surface(this.s)
    if (this.surface !== before && (this.surface === 'water' || this.surface === 'mud') && !flying) this.splash = Math.max(this.splash, speed)
    const side = Math.sign(this.d) || 1, up = Math.abs(this.d) + this.reach - 0.25 > this.track.half
    this.kerb = up && !flying && this.track.kerb(this.s, side) ? side : 0
    this.rough = up && !this.kerb && !flying
  }

  /** Follows the road up and down, and leaves it where it drops away faster than the car can fall. */
  private fly(dt: number) {
    const { y } = this.track.at(this.s), climb = this.slope * this.v
    this.vy -= CAR.gravity * dt
    const free = this.y + this.vy * dt
    if (free > y + 0.004 && this.v > 8) { this.y = free; this.air += dt; return }
    if (this.air > 0.12) this.landed = Math.max(this.landed, climb - this.vy)
    this.y = y; this.vy = climb; this.air = 0
  }
  /** Works out where on the track the car is. */
  settle() {
    const at = this.track.locate(this.x, this.z, this.s)
    this.s = at.s; this.d = at.d; this.curve = at.frame.curve; this.angle = wrap(this.yaw - at.frame.yaw)
    this.slope = at.frame.slope * Math.cos(this.angle)
  }
  /** The walls across the two ends of an open stage. */
  private stop() {
    const { track } = this, end = track.length - CAR.halfLength - 1, s = clamp(this.s, CAR.halfLength + 1, end), over = this.s - s
    if (!over) return
    const { yaw } = track.at(s)
    this.x -= Math.sin(yaw) * over; this.z -= Math.cos(yaw) * over; this.s = s
    if (Math.cos(this.way - yaw) * this.v * over > 0) { this.hit = Math.max(this.hit, Math.abs(this.v)); this.v *= -0.2 }
  }
  /** Keeps the whole car, not just its middle, inside the barriers. A graze costs little, and head-on costs nearly everything. */
  private barrier(dt: number) {
    const limit = this.track.edge - this.reach
    if (Math.abs(this.d) <= limit) return
    const side = Math.sign(this.d), road = wrap(this.yaw - this.angle), rx = -Math.cos(road), rz = Math.sin(road), over = Math.abs(this.d) - limit
    this.x -= rx * side * over; this.z -= rz * side * over; this.d = side * limit
    let vx = Math.sin(this.way) * this.v, vz = Math.cos(this.way) * this.v
    const into = (vx * rx + vz * rz) * side
    if (into > 0) {
      this.hit = Math.max(this.hit, into)
      vx -= rx * side * into * 1.25; vz -= rz * side * into * 1.25
      this.head(vx, vz)
      this.v *= 1 - Math.min(0.35, into * 0.018)
    }
    this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 14 * dt) // scraping along it
    // Swing the nose back towards the road.
    const along = Math.cos(this.angle) < 0 ? Math.PI : 0, turn = wrap(along - this.angle) * Math.min(1, 5 * dt)
    this.yaw = wrap(this.yaw + turn); this.angle = wrap(this.angle + turn)
  }
  /** Sets the speed and direction from a velocity, keeping reverse as reverse. */
  private head(vx: number, vz: number) {
    const back = vx * Math.sin(this.yaw) + vz * Math.cos(this.yaw) < 0 ? -1 : 1
    this.v = Math.hypot(vx, vz) * back
    if (Math.abs(this.v) > 0.5) this.way = Math.atan2(vx * back, vz * back)
  }
  get velocity(): [number, number] { return [Math.sin(this.way) * this.v, Math.cos(this.way) * this.v] }
  /** A bump from another car: moved apart by (px, pz), and its velocity changed by (dx, dz). */
  knock(px: number, pz: number, dx: number, dz: number) {
    const [vx, vz] = this.velocity
    this.x += px; this.z += pz
    this.hit = Math.max(this.hit, Math.hypot(dx, dz))
    this.head(vx + dx, vz + dz)
    this.settle(); this.barrier(0)
  }
}
