import { CARS, PAINTS } from '../game/Car'
import type { Control, Input } from '../game/Input'
import { MANNERS, ordinal, starsIn } from '../game/Race'
import type { Race } from '../game/Race'
import { loadBest, loadChoice, PODIUM, saveChoice, unlocked } from '../game/Storage'
import { Track } from '../game/Track'
import { RACES, TRACKS } from '../game/Tracks'
import { digits } from '../roundel'
import { icons } from './icons'
import { LOGO } from './logo'

export const clock = (s: number) => { const t = Math.floor(s * 100 + 1e-6); return `${Math.floor(t / 6000)}:${String(Math.floor(t / 100) % 60).padStart(2, '0')}.${String(t % 100).padStart(2, '0')}` }
const IDS = TRACKS.map(t => t.id)
/** The time trial is open from the start, and ?unlock opens every track. Never saved. */
export const open = (i: number, cheat = true) => i >= RACES || cheat && new URLSearchParams(location.search).has('unlock') || unlocked(IDS, i)
export interface Choice { track: number; manners: number; car: number }
export interface Actions { start(): void; next(): void; resume(): void; restart(): void; menu(): void; pause(): void; mute(): void; garage(): void; choose(what: keyof Choice | 'look'): void; turn(by: number): void }

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
const starRow = (stars: boolean[]) => `<span class="stars" aria-label="${stars.filter(Boolean).length} of 3 stars">${stars.map(s => `<i class="${s ? 'on' : ''}">${icons.star}</i>`).join('')}</span>`
const pad = (control: Control, label: string, icon: string, text = '') => `<button class="pad ${control}" data-control="${control}" aria-label="${label}">${icon}${text && `<span>${text}</span>`}</button>`
/** A track as an outline, in a box that fits it. */
function outline(t: Track, extra = '') {
  const xs = t.points.map(p => p.x), zs = t.points.map(p => p.z), x = Math.min(...xs) - 16, z = Math.min(...zs) - 16
  const d = t.points.filter((_, i) => i % 3 === 0 || i === t.points.length - 1).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join('') + (t.open ? '' : 'z')
  const lines = (t.open ? [t.line, t.line + t.goal] : [t.line]).map(s => { const a = t.beside(s, -15), b = t.beside(s, 15); return `M${a.x} ${a.z}L${b.x} ${b.z}` }).join('')
  return `<svg viewBox="${x} ${z} ${Math.max(...xs) + 16 - x} ${Math.max(...zs) + 16 - z}" aria-hidden="true"><path class="way" d="${d}"/><path class="line" d="${lines}"/>${extra}</svg>`
}
const OUTLINES = TRACKS.map(def => outline(new Track(def)))
/** How a car compares with the others, from a short bar for the worst to a full one for the best. */
const STATS = ([['Speed', 'top'], ['Acceleration', 'accel'], ['Grip', 'corner'], ['Boost', 'boost']] as const).map(([name, key]) => {
  const all = CARS.map(c => c[key]), least = Math.min(...all), most = Math.max(...all)
  return { name, share: all.map(v => 0.35 + 0.65 * (v - least) / (most - least)) }
})
const HEADLINES = ['', 'All tied up', 'So close', 'On the podium']
/** Against the clock, by how many of the times were beaten. */
const HOMECOMINGS = ['Dinner’s in the dog', 'Home, just about', 'Home in good time', 'Home before the kettle']

export class UI {
  readonly root = document.createElement('div')
  readonly choice: Choice = { track: loadChoice('track', TRACKS.length), manners: loadChoice('manners', MANNERS.length), car: loadChoice('car', CARS.length) }
  /** Which paint each car has on, and its number. */
  private paints = CARS.map(c => loadChoice(`paint:${c.id}`, PAINTS.length, PAINTS.findIndex(([, colour]) => colour === c.colour)))
  readonly numbers = CARS.map(c => loadChoice(`number:${c.id}`, 100, c.number))
  /** Whether the turntable is turning by itself. */
  spinning = !matchMedia('(prefers-reduced-motion: reduce)').matches
  /** The parts that players hold, for vibration. */
  readonly thumbs: HTMLElement[]
  /** Where the garage's cars are drawn: the big one, and one for each card. */
  readonly stage: Element
  readonly windows: Element[]
  private $ = <T extends Element = HTMLElement>(s: string) => this.root.querySelector<T>(s)!
  private actions: Actions
  private toastTimer = 0
  private dots: SVGCircleElement[] = []
  private shown: Record<string, string> = {}

  constructor(parent: HTMLElement, input: Input, actions: Actions) {
    this.actions = actions
    if (!open(this.choice.track)) this.choice.track = 0
    this.root.className = 'ui'
    this.root.innerHTML = `
      <section class="title" aria-label="Title screen">
        <h1 class="lockup">${LOGO}</h1>
        <div class="setup">
          <div class="tracks" role="group" aria-label="Track"></div>
          <div class="rivals" role="radiogroup" aria-label="Rivals"><b></b>${MANNERS.map((_, i) => `<label class="pill"><input type="radio" name="manners" value="${i}"><span></span></label>`).join('')}</div>
          <button class="big to-garage"><span>Choose your car</span> ${icons.right}</button>
        </div>
        <p class="keys"><span><kbd>← → ↑ ↓</kbd> or <kbd>WASD</kbd> Drive</span><span><kbd>Space</kbd> Handbrake</span><span><kbd>B</kbd> Boost</span><span><kbd>R</kbd> Reset</span></p>
      </section>
      <section class="garage" aria-label="Garage">
        <button class="back" aria-label="Back to the tracks">${icons.back}</button>
        <div class="stage"><div class="grab" tabindex="0" role="group" aria-label="Turntable: drag it, or use the left and right arrow keys"></div><button class="spin"></button></div>
        <div class="lineup" role="radiogroup" aria-label="Car">${CARS.map((c, i) => `<label class="bay"><input type="radio" name="car" value="${i}"><i class="window"></i><span>${c.name}</span></label>`).join('')}</div>
        <div class="spec">
          <h2></h2><p class="about"></p>
          <label class="number">Number<select name="number">${Array.from({ length: 100 }, (_, i) => `<option value="${i}">${digits(i)}</option>`).join('')}</select></label>
          <dl class="stats">${STATS.map(s => `<div><dt>${s.name}</dt><dd role="meter" aria-label="${s.name}" aria-valuemin="0" aria-valuemax="100"><i></i></dd></div>`).join('')}</dl>
          <div class="paints" role="radiogroup" aria-label="Colour">${PAINTS.map(([name, colour], i) => `<label style="--paint:${hex(colour)}" title="${name}"><input type="radio" name="paint" value="${i}" aria-label="${name}"><span></span></label>`).join('')}</div>
        </div>
        <button class="big go">${icons.play} <span>Race</span></button>
      </section>
      <section class="hud" aria-label="Race">
        <div class="card place"><b></b><span class="lap"></span></div>
        <div class="card time"><b>0:00.00</b><span class="best"></span></div>
        <div class="map" aria-hidden="true"></div>
        <div class="call" aria-hidden="true"><div><i>${icons.up}</i><b></b></div><span></span></div>
        <div class="gauge" role="meter" aria-label="Boost" aria-valuemin="0" aria-valuemax="100"><i></i><span>Boost</span></div>
        <div class="lights" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="toast" role="status" aria-live="polite"></div>
      </section>
      <nav class="tools" aria-label="Game controls"><button class="mute"></button><button class="pause" aria-label="Pause">${icons.pause}</button></nav>
      <div class="touch-controls">
        <div class="steer">${pad('left', 'Steer left', icons.left)}${pad('right', 'Steer right', icons.right)}</div>
        <div class="pedals">${pad('handbrake', 'Handbrake', icons.skid, 'Skid')}${pad('boost', 'Boost', icons.boost, 'Boost')}${pad('brake', 'Brake and reverse', icons.stop, 'Brake')}${pad('throttle', 'Drive', icons.up, 'Drive')}</div>
        <div class="rescue">${pad('reset', 'Back to the middle of the road', icons.reset)}</div>
      </div>
      <section class="sheet paused" aria-label="Paused" hidden><div>
        <h2>Pit stop</h2>
        <button class="big resume">${icons.play} <span>Carry on</span></button>
        <button class="big plain restart">${icons.reset} <span>Start again</span></button>
        <button class="link menu">Retire</button>
      </div></section>
      <section class="sheet results" aria-label="Results" hidden><div>
        <h2></h2>
        <ol class="order"></ol>
        <div class="summary">
          <ul class="won"></ul>
          <dl></dl>
          <p class="opened"></p>
          <button class="big next">${icons.play} <span></span></button>
          <button class="big plain restart">${icons.reset} <span>Race again</span></button>
          <button class="link menu">Tracks and cars</button>
        </div>
      </div></section>`
    parent.append(this.root)
    this.root.querySelectorAll<HTMLElement>('.touch-controls > div').forEach(el => input.bind(el))
    this.thumbs = [...this.root.querySelectorAll<HTMLElement>('.steer .pad, .pedals .pad')]
    const on = (s: string, f: () => void) => this.root.querySelectorAll(s).forEach(el => el.addEventListener('click', f))
    on('.go', actions.start); on('.next', actions.next); on('.resume', actions.resume); on('.restart', actions.restart); on('.menu', actions.menu); on('.pause', actions.pause); on('.mute', actions.mute); on('.to-garage', actions.garage); on('.back', actions.menu)
    for (const what of ['manners', 'car'] as const) this.root.querySelectorAll<HTMLInputElement>(`[name=${what}]`).forEach(el => {
      el.checked = +el.value === this.choice[what]
      el.addEventListener('change', () => this.pick(what, +el.value))
    })
    this.root.querySelectorAll<HTMLInputElement>('[name=paint]').forEach(el => el.addEventListener('change', () => {
      const { car } = this.choice
      this.paints[car] = +el.value; saveChoice(`paint:${CARS[car].id}`, +el.value); this.spec(); actions.choose('look')
    }))
    const number = this.$<HTMLSelectElement>('[name=number]')
    number.addEventListener('change', () => { const { car } = this.choice; this.numbers[car] = +number.value; saveChoice(`number:${CARS[car].id}`, +number.value); actions.choose('look') })
    this.turntable()
    this.stage = this.$('.stage'); this.windows = [...this.root.querySelectorAll('.window')]
    const touch = () => document.body.classList.add('touch')
    if (matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch') === '1') touch()
    addEventListener('touchstart', touch, { once: true, passive: true })
    this.root.addEventListener('contextmenu', e => e.preventDefault())
  }
  get colours() { return this.paints.map(i => PAINTS[i][1]) }
  private pick(what: keyof Choice, i: number) { this.choice[what] = i; saveChoice(what, i); this.spec(); this.rivals(); this.actions.choose(what) }
  /** Drag the turntable round, or stop it. Turning it yourself stops it too, so that it stays where you leave it. */
  private turntable() {
    const grab = this.$('.grab'), button = this.$('.spin'), spin = (on: boolean) => { this.spinning = on; button.innerHTML = on ? icons.pause : icons.play; button.ariaLabel = on ? 'Stop the turntable' : 'Start the turntable' }
    let last: number | undefined, moved = 0
    grab.addEventListener('pointerdown', e => { if (e.isPrimary && !e.button) { last = e.clientX; moved = 0; grab.setPointerCapture(e.pointerId) } })
    grab.addEventListener('pointermove', e => {
      if (last === undefined || !e.isPrimary) return
      const by = e.clientX - last; last = e.clientX; moved += Math.abs(by)
      if (moved > 4) { spin(false); this.actions.turn(by / Math.min(grab.clientWidth, grab.clientHeight * 1.8) * 2.4) }
    })
    for (const end of ['pointerup', 'pointercancel']) grab.addEventListener(end, () => { last = undefined })
    grab.addEventListener('keydown', e => { const by = { ArrowLeft: -0.15, ArrowRight: 0.15 }[e.key]; if (by) { spin(false); this.actions.turn(by) } })
    button.addEventListener('click', () => spin(!this.spinning)); spin(this.spinning)
  }
  /** The chosen car's name, figures, paint and number. */
  private spec() {
    const { car } = this.choice
    this.$('.spec h2').textContent = CARS[car].name; this.$('.about').textContent = CARS[car].note
    this.$('.garage').style.setProperty('--paint', hex(this.colours[car]))
    this.root.querySelectorAll<HTMLElement>('.stats dd').forEach((el, i) => { const share = STATS[i].share[car]; el.style.setProperty('--share', String(share)); el.ariaValueNow = String(Math.round(share * 100)) })
    this.root.querySelectorAll<HTMLInputElement>('[name=paint]').forEach(el => { el.checked = +el.value === this.paints[car] })
    this.$<HTMLSelectElement>('[name=number]').value = String(this.numbers[car])
  }
  private text(s: string, value: string) { if (this.shown[s] !== value) this.$(s).textContent = this.shown[s] = value }

  private screen(name: 'title' | 'garage' | 'playing' | 'paused' | 'results') {
    document.body.dataset.screen = name
    this.$('.paused').hidden = name !== 'paused'; this.$('.results').hidden = name !== 'results'
    this.$('.title').inert = name !== 'title'; this.$('.garage').inert = name !== 'garage'
  }
  /** Who to beat: three kinds of rival, or three times. */
  private rivals() {
    const { open: trial } = TRACKS[this.choice.track]
    this.$('.rivals > b').textContent = trial ? 'Beat' : 'Rivals'; this.$('.rivals').ariaLabel = trial ? 'Time to beat' : 'Rivals'
    this.root.querySelectorAll('.pill span').forEach((el, i) => { el.innerHTML = trial ? `${MANNERS[i].time} <small>${clock(trial.times[i]).slice(0, -3)}</small>` : MANNERS[i].name })
  }
  title() {
    this.screen('title'); this.toast(''); this.rivals()
    const list = this.$('.tracks')
    list.innerHTML = TRACKS.map((t, i) => {
      const best = loadBest(t.id), free = open(i)
      return `<button class="track ${t.light}" ${free ? '' : 'disabled'} aria-pressed="${i === this.choice.track}">${OUTLINES[i]}<b>${t.name}</b>${free ? `${starRow(best?.stars ?? [false, false, false])}<small>${best ? clock(best.lap) : t.open ? 'Time trial' : `${t.laps} laps`}</small>` : `<span class="lock">${icons.lock}</span><small>Top ${PODIUM} in ${TRACKS[i - 1].name}</small>`}</button>`
    }).join('')
    list.querySelectorAll('button').forEach((el, i) => el.addEventListener('click', () => {
      list.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)))
      this.pick('track', i)
    }))
  }
  garage() { this.screen('garage'); this.spec(); this.$('.go span').textContent = TRACKS[this.choice.track].open ? 'Set off' : 'Race' }
  /** Chooses the next track, from the results. */
  advance() { this.choice.track++; saveChoice('track', this.choice.track) }
  load(race: Race) {
    const { track, racers } = race
    this.$('.map').innerHTML = outline(track, racers.map(() => '<circle/>').reverse().join(''))
    this.dots = [...this.root.querySelectorAll<SVGCircleElement>('.map circle')].reverse()
    this.dots.forEach((el, i) => { el.setAttribute('r', i ? '9' : '13'); el.style.fill = hex(racers[i].colour); el.classList.toggle('you', !i) })
    this.shown = {}
    this.$('.hud').classList.toggle('solo', race.solo)
  }
  play() { this.screen('playing'); if (document.activeElement instanceof HTMLElement) document.activeElement.blur() }
  pause() { this.screen('paused'); this.$('.resume').focus({ preventScroll: true }) }
  muted(on: boolean) { const b = this.$('.mute'); b.innerHTML = on ? icons.muted : icons.sound; b.setAttribute('aria-label', on ? 'Unmute' : 'Mute') }

  results(race: Race, stars: boolean[], record: boolean, opened: boolean, onStar: (i: number) => void) {
    this.screen('results')
    const { place, manners } = race, last = this.choice.track >= RACES - 1, el = this.$('.results')
    el.querySelector('h2')!.textContent = race.solo ? HOMECOMINGS[starsIn(race.player.finish, race.targets).filter(Boolean).length] : HEADLINES[place] ?? 'Came undone'
    const name = (m: typeof MANNERS[number]) => race.solo ? m.time : m.name
    this.order(race)
    el.querySelector('.won')!.innerHTML = MANNERS.map((m, i) => `<li class="${stars[i] ? 'on' : ''}" style="--i:${i}"><i>${icons.star}</i>${i === manners ? `<u>${name(m)}</u>` : name(m)}</li>`).join('')
    el.querySelector('dl')!.innerHTML = [[race.solo ? 'Your time' : 'Best lap', `${clock(race.bestLap)}${record ? ' <mark>New best</mark>' : ''}`], ['Sideways', `${Math.round(race.flair * 100)}%`]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
    const on = !last && open(this.choice.track + 1)
    this.$('.opened').textContent = opened ? `${TRACKS[this.choice.track + 1].name} is open` : !on && !last ? `Finish in the top ${PODIUM} to open ${TRACKS[this.choice.track + 1].name}` : ''
    this.$('.next').toggleAttribute('hidden', !on)
    if (on) this.$('.next span').textContent = TRACKS[this.choice.track + 1].name
    stars.forEach((s, i) => { if (s) setTimeout(() => { if (document.body.dataset.screen === 'results') onStar(i) }, 350 + i * 260) })
    el.querySelector<HTMLElement>(on ? '.next' : '.restart')!.focus({ preventScroll: true })
  }
  /** Who came where. Called again as the rest come in. */
  order({ order, player, solo, targets }: Race) {
    if (solo) { // against the clock, the times to beat come home instead
      const all = [...targets.map((time, i) => ({ name: MANNERS[i].time, time, you: false })), { name: 'You', time: player.finish, you: true }].sort((a, b) => a.time - b.time || +b.you - +a.you)
      this.$('.order').innerHTML = all.map(r => `<li class="${r.you ? 'you' : ''}" style="--paint:${r.you ? hex(player.colour) : 'transparent'}"><b></b><i></i><span>${r.name}</span><span>${clock(r.time)}</span></li>`).join('')
      return
    }
    this.$('.order').innerHTML = order.map((r, i) => `<li class="${r === player ? 'you' : ''}" style="--paint:${hex(r.colour)}"><b>${ordinal(i + 1)}</b><i></i><span>${r.name}</span><span>${!r.finish ? 'Still out there' : r.finish <= player.finish ? clock(r.finish) : `+${(r.finish - player.finish).toFixed(2)}`}</span></li>`).join('')
  }
  toast(text: string, warn = false) {
    const el = this.$('.toast')
    clearTimeout(this.toastTimer)
    el.className = 'toast'; void el.offsetWidth
    el.textContent = text; if (!text) return
    el.classList.add('show'); el.classList.toggle('warn', warn)
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2200)
  }
  /** How many of the three start lights are on, or -1 for none and out of sight. */
  lights(n: number) { const el = this.$('.lights'); el.classList.toggle('show', n >= 0); el.querySelectorAll('i').forEach((l, i) => l.classList.toggle('on', i < n)) }
  /** The co-driver: which way the next corner goes, how tight it is, and what's in the way. */
  private call({ track, player: { car, finish } }: Race) {
    const ahead = 34 + Math.max(0, car.v) * 1.5, note = finish ? undefined : track.note(car.s, ahead), trouble = finish ? '' : track.hazard(car.s, ahead), el = this.$('.call')
    el.classList.toggle('show', !!note || !!trouble); el.classList.toggle('plain', !note)
    if (note) { this.text('.call b', String(note.grade)); el.style.setProperty('--turn', `${Math.round(note.side * Math.min(150, Math.max(35, note.turn * 57)))}deg`); el.classList.toggle('left', note.side < 0) }
    this.text('.call span', trouble)
  }
  /** Called every frame; only touches the page when something has changed. */
  update(race: Race) {
    const { car } = race.player
    if (race.solo) { this.text('.place b', `${Math.max(0, Math.min(100, Math.floor(race.player.distance / race.track.goal * 100)))}%`); this.text('.lap', `Beat ${clock(race.target)}`) }
    else { this.text('.place b', ordinal(race.place)); this.text('.lap', `Lap ${race.lap}/${race.laps}`) }
    this.call(race)
    this.text('.time b', clock(race.player.finish || race.time)); this.text('.best', race.bestLap && !race.solo ? `Best ${clock(race.bestLap)}` : '')
    const g = this.$('.gauge')
    g.style.setProperty('--charge', String(car.charge)); g.classList.toggle('full', car.charge >= 1); g.classList.toggle('on', car.boosting); g.classList.toggle('filling', car.sideways > 0.1)
    const percent = String(Math.round(car.charge * 10) * 10); if (g.ariaValueNow !== percent) g.ariaValueNow = percent
    race.racers.forEach((r, i) => this.dots[i].setAttribute('transform', `translate(${r.car.x.toFixed(1)} ${r.car.z.toFixed(1)})`))
  }
}
