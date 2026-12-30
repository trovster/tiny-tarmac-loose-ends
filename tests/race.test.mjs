import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { modules } from './harness.mjs'
const { server, result: [{ TRACKS, RACES }, { Track, VERGE }, { Car, CARS, CAR }, { Race, MANNERS, RIVALS, starsFor, starsIn, ordinal }, Storage, { soil }] } = await modules(['game/Tracks', 'game/Track', 'game/Car', 'game/Race', 'game/Storage', 'cars'])
after(() => server.close())
const DT = 1 / 120, tracks = TRACKS.map(def => new Track(def)), GO = { steer: 0, throttle: 1, brake: 0, boost: 0, handbrake: 0 }
const laps = tracks.slice(0, RACES), trial = tracks[RACES], circuit = tracks.find(t => t.bridge)
const store = new Map()
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
beforeEach(() => store.clear())

test('tracks run smoothly, with room for the barrier inside every corner', () => {
  for (const t of tracks) {
    t.points.forEach((p, i) => {
      if (t.open && i === t.points.length - 1) return
      const q = t.points[(i + 1) % t.points.length], gap = Math.hypot(q.x - p.x, q.z - p.z)
      assert.ok(Math.abs(gap - t.step) < 0.02, `${t.def.name}: ${gap} m between points at ${(i * t.step).toFixed(0)} m`)
    })
    for (const b of t.bends) assert.ok(b.radius > t.edge + 1, `${t.def.name}: corner at ${b.from.toFixed(0)} m is too tight`)
    const line = t.at(0)
    assert.equal(line.curve, 0); assert.equal(t.at(t.open ? t.line - 4 : -32).curve, 0, `${t.def.name}: the grid is on a corner`)
  }
})
test('no two parts of a track overlap, except at the bridge', () => {
  for (const t of tracks) for (let i = 0; i < t.points.length; i += 3) for (let j = 0; j < i; j += 3) {
    if (Math.abs(t.gap(i * t.step, j * t.step)) < 60) continue
    const gap = Math.hypot(t.points[i].x - t.points[j].x, t.points[i].z - t.points[j].z)
    if (t.bridge && [i, j].every(k => Math.min(Math.abs(t.gap(t.bridge.over, k * t.step)), Math.abs(t.gap(t.bridge.under, k * t.step))) < 60)) continue
    assert.ok(gap > 2 * t.edge + 4, `${t.def.name}: ${(i * t.step).toFixed(0)} m and ${(j * t.step).toFixed(0)} m are ${gap.toFixed(0)} m apart`)
  }
})
test('a place on the road is found again', () => {
  for (const t of tracks) for (let s = 2; s < t.length - 2; s += 13) for (const d of [-t.half, 0, t.half]) {
    const p = t.beside(s, d), at = t.locate(p.x, p.z, s + 4)
    assert.ok(Math.abs(t.gap(at.s, s)) < 0.4 && Math.abs(at.d - d) < 0.15, `${t.def.name} ${s} ${d}: ${at.s} ${at.d}`)
  }
})
test('steering right goes right', () => {
  const c = new Car(tracks[0], CARS[0]); c.reset(-30, 0)
  for (let i = 0; i < 90; i++) c.step(DT, { ...GO, steer: 1 })
  assert.ok(c.d > 0.5)
})
test('no car gets past the barriers, whatever it does', () => {
  let seed = 7
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  for (const t of tracks) for (const def of CARS) {
    const c = new Car(t, def); c.reset(0, 0); c.charge = 1
    let drive = GO
    for (let i = 0; i < 120 * 60; i++) {
      if (i % 40 === 0) drive = { steer: Math.round(rand() * 2 - 1), throttle: rand() > 0.1 ? 1 : 0, brake: rand() > 0.85 ? 1 : 0, boost: rand() > 0.6 ? 1 : 0, handbrake: rand() > 0.8 ? 1 : 0 }
      if (i % 900 === 0) c.charge = 1
      c.step(DT, drive)
      assert.ok(Number.isFinite(c.x + c.z + c.v + c.yaw) && t.distance(c.x, c.z) < t.half + VERGE && (!t.open || c.s > 2 && c.s < t.length - 2), `${t.def.name} ${def.name}`)
      assert.ok(c.v < CAR.top * 1.3)
    }
  }
})
test('the handbrake swings the tail out, and it comes back', () => {
  const swing = handbrake => { const c = new Car(tracks[0], CARS[0]); c.reset(-60, 0); c.v = 26; for (let i = 0; i < 60; i++) c.step(DT, { ...GO, steer: 1, handbrake }); return c }
  const out = c => Math.abs(Math.atan2(Math.sin(c.yaw - c.way), Math.cos(c.yaw - c.way))), plain = swing(0), skid = swing(1)
  assert.ok(out(skid) > 0.45 && out(skid) > out(plain) * 2, `${out(skid)} against ${out(plain)}`)
  assert.ok(skid.slide > 0.4 && skid.v < plain.v && skid.v > 12)
  for (let i = 0; i < 75; i++) skid.step(DT, GO) // sand lets go slowly
  assert.ok(out(skid) < 0.05)
})
test('no rival has your colour or your number', () => {
  for (const { colour, number } of RIVALS) {
    const [me, ...rest] = new Race(tracks[0], { manners: 0, colour, number }).racers
    assert.ok(me.colour === colour && me.number === number && rest.every(r => r.colour !== colour && r.number !== number))
  }
})
test('going sideways fills the boost, on every surface, and going straight does not', () => {
  for (const [track, name] of [[0, 'sand'], [1, 'earth'], [2, 'snow'], [3, 'tarmac'], [5, 'gravel']]) {
    const run = drive => { const c = new Car(tracks[track], CARS[0]); c.reset(tracks[track].open ? 300 : -60, 0); c.v = 26; for (let i = 0; i < 70; i++) c.step(DT, { ...GO, ...drive }); return c }
    assert.equal(tracks[track].def.surface, name)
    assert.ok(run({ steer: 1, handbrake: 1 }).charge > 0.05, name); assert.equal(run({}).charge, 0, name)
  }
})
test('mud and water slow a car down, and ice hardly turns it', () => {
  const on = surface => { const c = new Car(tracks[3], CARS[0]); c.reset(-60, 0); c.v = 30; c.track.surface = () => surface; for (let i = 0; i < 60; i++) c.step(DT, { ...GO, steer: 0.5 }); delete c.track.surface; return c }
  const dry = on('tarmac')
  for (const wet of ['mud', 'water']) assert.ok(on(wet).v < dry.v - 4, wet)
  assert.ok(Math.abs(on('ice').way - on('ice').yaw) > Math.abs(dry.way - dry.yaw))
})
test('the bridge goes over the road, and cars above and below it never touch', () => {
  const { over, under } = circuit.bridge, up = circuit.at(over), down = circuit.at(under)
  assert.ok(Math.hypot(up.x - down.x, up.z - down.z) < 2 && up.y - down.y > 5)
  const race = new Race(circuit, { manners: 0 }); race.countdown = 0; race.racers.length = 2
  const [a, b] = race.racers; a.car.reset(over, 0); b.car.reset(under, 0); race.bump()
  assert.ok(!a.car.hit && !b.car.hit)
})
test('the arrow boards point the way the road goes', () => {
  const ways = new Set()
  for (const t of tracks) for (const b of t.bends) {
    const p = t.board(b, 0), road = t.at((b.from + b.to) / 2)
    const x = Math.cos(p.yaw) * p.way, z = -Math.sin(p.yaw) * p.way // the board's own right, in the world
    assert.ok(x * Math.sin(road.yaw) + z * Math.cos(road.yaw) > 0.99, `${t.def.name}: corner at ${b.from.toFixed(0)} m points back`)
    assert.ok(Math.sin(p.yaw) * (road.x - p.x) + Math.cos(p.yaw) * (road.z - p.z) > 0, `${t.def.name}: a board faces away`)
    ways.add(p.way)
  }
  assert.equal(ways.size, 2)
})
test('Monte Carload has a tunnel, long enough to notice and clear of the start', () => {
  const t = tracks[3], [from, to] = t.def.tunnel.map(v => v * t.length)
  assert.ok(from > 30 && to - from > 90); assert.ok(t.inside((from + to) / 2) && !t.inside(0) && !t.inside(to + 1))
  assert.ok(t.covered(from - 5) && !t.covered(from - 40)); assert.equal(t.hazard(from - 20, 40), 'Tunnel')
})
test('cars get dirty where it is dirty, and water washes them', () => {
  const after = (dirt, on, seconds) => { for (let i = 0; i < seconds * 120; i++) dirt = soil(dirt, on, 30, 0, DT); return dirt }
  const [mud, earth, gravel, sand, snow, tarmac] = ['mud', 'earth', 'gravel', 'sand', 'snow', 'tarmac'].map(s => after(0, s, 3))
  assert.ok(mud > earth * 3 && earth > gravel && gravel >= sand && sand > snow && snow > 0 && tarmac === 0)
  assert.ok(after(1, 'water', 1) < 0.1 && after(1, 'water', 0.3) > 0.5); assert.equal(after(0.9, 'tarmac', 5), 0.9); assert.ok(after(0, 'mud', 60) === 1)
})
test('a fast car takes off over a crest, and lands', () => {
  const t = tracks[0], [at] = t.def.crests[1], c = new Car(t, CARS[0]); c.reset(at * t.length - 30, 0); c.v = 36
  let air = 0
  for (let i = 0; i < 240; i++) { c.step(DT, GO); air = Math.max(air, c.air) }
  assert.ok(air > 0.2 && c.air === 0 && c.landed > 0, `${air} s in the air`)
})
test('the co-driver calls the next corner and hazard, and nothing after the finish', () => {
  for (const t of tracks) for (const b of t.bends) {
    if (t.open && b.from > t.line + t.goal) continue
    const n = t.note(b.from - 5, 60); assert.ok(n && n.side === b.side && n.grade >= 1 && n.grade <= 6, t.def.name)
  }
  const water = trial.def.zones.find(z => z[2] === 'water')[0] * trial.length
  assert.equal(trial.hazard(water - 20, 60), 'Water'); assert.equal(trial.note(trial.line + trial.goal - 10, 500), undefined)
})
test('boost is faster, and runs out', () => {
  const t = tracks[2], run = charge => { const c = new Car(t, CARS[0]); c.reset(-60, 0); c.v = 30; c.charge = charge; for (let i = 0; i < 180; i++) c.step(DT, { ...GO, boost: 1 }); return c }
  assert.ok(run(1).v > run(0).v + 4)
  assert.ok(run(0.2).charge === 0)
})
test('driving backwards over the line is not a lap', () => {
  const race = new Race(tracks[0], { manners: 0 }); race.racers.length = 1; race.countdown = 0
  for (let i = 0; i < 120 * 20; i++) { const r = Math.floor(i / 300) % 2; race.step(DT, { steer: 0, throttle: r ? 0 : 0.6, brake: r ? 1 : 0, boost: 0, handbrake: 0 }) }
  assert.equal(race.player.laps.length, 0)
})
test('everyone finishes every race, and ruder is faster', () => {
  for (const t of laps) {
    let last = Infinity
    for (const manners of MANNERS.keys()) {
      const race = new Race(t, { manners, auto: true })
      let stuck = 0
      const recover = race.recover.bind(race); race.recover = r => { stuck++; recover(r) }
      while (!race.racers.every(r => r.finish) && race.time < 300) race.step(DT)
      assert.ok(race.racers.every(r => r.finish && r.laps.length === t.def.laps), `${t.def.name} ${manners}`)
      assert.ok(stuck < 3, `${t.def.name} ${manners}: stuck ${stuck} times`)
      const best = Math.min(...race.racers.slice(1).map(r => r.finish))
      assert.ok(best < last, `${t.def.name}: ${manners} isn't faster`); last = best
    }
    for (const car of CARS) { // the same driver in the player's car, on an empty road, beats the fastest rude rival
      const race = new Race(t, { manners: 2, car, auto: true }); race.racers.length = 1; race.player.driver.pace = 0.98 // flat out, it overdoes it on snow
      while (!race.player.finish) race.step(DT)
      assert.ok(race.player.finish < last * 0.99, `${t.def.name} in ${car.name}: ${race.player.finish} against ${last}`)
    }
  }
})
test('the time trial is you against the clock, and hard is tough but beatable', () => {
  const { times, splits } = trial.def.open, drive = (manners, car) => { const race = new Race(trial, { manners, car, auto: true }), gaps = []; assert.equal(race.racers.length, 1); while (!race.player.finish) { race.step(DT); if (race.split && gaps[race.split.quarter - 1] === undefined) gaps.push(race.split.gap) } return { time: race.player.finish, gaps } }
  assert.ok(times[0] > times[1] && times[1] > times[2])
  for (const car of CARS) { // the computer's tidy lap has a little in hand, in any car
    const { time, gaps } = drive(2, car)
    assert.ok(time < times[2] * 0.98 && time > times[2] * 0.92, `${car.name}: ${time}`)
    assert.equal(gaps.length, 3)
    gaps.forEach((g, i) => assert.ok(Math.abs(g - (time - times[2]) * splits[i]) < 1, `${car.name}, quarter ${i + 1}: ${g}`))
  }
  assert.deepEqual(starsIn(times[1], times), [true, true, false]); assert.deepEqual(starsIn(0, times), [false, false, false])
})
test('the same race runs the same way every time', () => {
  const run = () => { const race = new Race(tracks[1], { manners: 1, auto: true }); for (let i = 0; i < 4000; i++) race.step(DT); return race.racers.map(r => r.distance) }
  assert.deepEqual(run(), run())
})
test('six tracks, one of them against the clock, at different times of day', () => {
  assert.ok(TRACKS.length === 6 && RACES === 5 && trial.open && new Set(TRACKS.map(t => t.light)).size === 6)
})
test('a harder win counts for the easier stars', () => {
  assert.deepEqual(starsFor(1, 0), [true, false, false]); assert.deepEqual(starsFor(1, 2), [true, true, true]); assert.deepEqual(starsFor(2, 2), [false, false, false])
  assert.deepEqual([1, 2, 3, 4, 6].map(ordinal), ['1st', '2nd', '3rd', '4th', '6th'])
})
test('a podium opens the next track, bests are kept, and bad data starts fresh', () => {
  const ids = TRACKS.map(t => t.id), { saveRace, unlocked, loadBest } = Storage
  assert.ok(unlocked(ids, 0) && !unlocked(ids, 1))
  saveRace(ids[0], [false, false, false], 4, 90, 28); assert.ok(!unlocked(ids, 1))
  saveRace(ids[0], [true, false, false], 1, 80, 25); assert.ok(unlocked(ids, 1) && !unlocked(ids, 2))
  assert.ok(saveRace(ids[0], [false, false, false], 5, 99, 24).record)
  assert.deepEqual(loadBest(ids[0]), { stars: [true, false, false], place: 1, time: 80, lap: 24 })
  for (const bad of ['{', '{"stars":3}', '[]', '7']) { store.set('tt-loose:track:' + ids[0], bad); assert.equal(loadBest(ids[0]), null) }
})
