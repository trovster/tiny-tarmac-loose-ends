const FONT = 'font-family="Barlow, sans-serif" font-weight="900" font-style="italic"'
/** A waving chequered flag, 5 squares by 3: `at` is a point on the cloth, from 0 to 1 each way. */
const at = (u: number, v: number) => `${(-17 + 122 * u - 9 * v).toFixed(1)} ${(46 + 72 * v - 8 * Math.sin(2 * Math.PI * u)).toFixed(1)}`
const cloth = (u0: number, u1: number, v0: number, v1: number) => {
  const across = Array.from({ length: 9 }, (_, i) => u0 + (u1 - u0) * i / 8)
  return `M${[...across.map(u => at(u, v0)), ...across.reverse().map(u => at(u, v1))].join('L')}z`
}
const SQUARES = Array.from({ length: 15 }, (_, i) => [i % 5, Math.floor(i / 5)]).filter(([x, y]) => (x + y) % 2 === 0).map(([x, y]) => cloth(x / 5, (x + 1) / 5, y / 3, (y + 1) / 3)).join('')
const POLE = 'M-35 168L-16 42'
/** The Flat Out flag, the same on every game in the series. */
export const FLAG = `<path d="${POLE}" stroke="#1d1e23" stroke-width="18" stroke-linecap="round"/><path d="${POLE}" stroke="#7b8594" stroke-width="7" stroke-linecap="round"/>
    <path fill="#fff" d="${cloth(0, 1, 0, 1)}"/><path fill="#1d1e23" d="${SQUARES}"/><path fill="none" stroke="#1d1e23" stroke-width="7" stroke-linejoin="round" d="${cloth(0, 1, 0, 1)}"/>`
/** The app icon: a rally car kicking up dirt, about 260 × 200 from the origin. */
const BODY = 'M8 158V120q0-13 14-15l32-4 32-30q7-7 18-7h42q12 0 20 8l27 28 42 9q18 4 18 20v29z', WING = 'M2 76h50v14H36l3 16H22l-4-16H2z', DIRT = 'M-16 212q0-22 24-26 40 6 78-2 44-10 84 2 40 8 78-4 26 8 28 30z'
const wheel = (x: number) => `<circle cx="${x}" cy="158" r="28" fill="#2f3138"/><circle cx="${x}" cy="158" r="11" fill="#fff6e4"/>`
const DUST = [[-4, 178, 20], [16, 192, 15], [-10, 150, 11]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')
/** The car on its own, without the flag or the ground, and the white border that goes behind it: for the icon and the logo. */
const CAR = `
    <path fill="#26272d" stroke-width="6" d="${WING}"/><path fill="#f0b46c" d="${BODY}"/>
    <path fill="#9fd0d8" stroke-width="7" d="M70 103l24-23h22v23zM130 80h14q7 0 11 5l17 18h-42z"/>
    <path fill="#d8352c" stroke="none" d="M12 126h236v13H12z"/>
    <circle cx="246" cy="123" r="12" fill="#fff6e4" stroke-width="6"/>${wheel(62)}${wheel(198)}`
const OUTLINE = `<path d="${BODY}"/><path d="${WING}"/><circle cx="62" cy="158" r="28"/><circle cx="198" cy="158" r="28"/>`
export const ICON = `
  <g fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"><path d="${DIRT}"/>${DUST}<g transform="rotate(-5 130 158)">${OUTLINE}</g><path transform="translate(128 -6) scale(1.02)" d="${cloth(0, 1, 0, 1)}"/><path d="M95 40l20 80"/></g>
  <g transform="translate(128 -6) scale(1.02)">${FLAG}</g>
  <g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">
    <path fill="#a8713d" d="${DIRT}"/>
    <g transform="rotate(-5 130 158)">${CAR}</g>
    <g fill="#e6cda2" stroke-width="7">${DUST}</g>
  </g>`
/** Where they stand on the logo: the flag is in the same place on every Flat Out game, and stays inside the end of the slab under it. */
const CAR_AT = 'translate(539 5) scale(1.03)', FLAG_AT = 'translate(860 34) scale(.95)'
/** The tagline, and again with a narrower outline: the wide one alone leaves see-through specks inside letters like o. */
const outlined = (text: string) => text + text.replace('stroke-width="14"', 'stroke-width="7"')
/** The title lockup: Tiny Tarmac's road-sign slabs with the car and the Flat Out flag, and a plate for the game's name. */
export const LOGO = `<svg class="logo-art" viewBox="0 -4 1000 604" role="img" aria-label="Tiny Tarmac: Loose Ends">
  <g transform="rotate(-3 500 300)">
    <g fill="#fff" stroke="#fff" stroke-width="34" stroke-linejoin="round"><path d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/><g transform="${FLAG_AT}"><path d="${cloth(0, 1, 0, 1)}"/><path d="${POLE}" stroke-width="50" stroke-linecap="round"/></g><g transform="${CAR_AT}">${OUTLINE}<path d="M62 130h136v56H62z"/></g><path d="M196 414h610l-14 102H182z"/></g>
    <path fill="#26272d" d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/>
    <path fill="#34353d" d="M66 372h880l-8 52H18l4-24z"/>
    <g fill="#f3ead6"><path d="M66 387h70l-2 12H64zM186 387h70l-2 12h-70zM306 387h70l-2 12h-70zM426 387h70l-2 12h-70zM546 387h70l-2 12h-70zM666 387h70l-2 12h-70zM786 387h70l-2 12h-70z"/></g>
    <g ${FONT}>
      <text x="92" y="190" font-size="156" fill="#ffbe3d" textLength="372" lengthAdjust="spacingAndGlyphs">TINY</text>
      <text x="58" y="364" font-size="216" fill="#fff" textLength="872" lengthAdjust="spacingAndGlyphs">TARMAC</text>
    </g>
    <g transform="${FLAG_AT}">${FLAG}</g>
    <g transform="${CAR_AT}"><g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">${CAR}</g></g>
    <path fill="#f0b46c" stroke="#26272d" stroke-width="10" stroke-linejoin="round" d="M196 416h610l-14 100H182z"/>
    <text x="494" y="497" text-anchor="middle" ${FONT} font-size="90" fill="#26272d" textLength="490" lengthAdjust="spacingAndGlyphs">LOOSE ENDS</text>
    ${outlined(`<text x="494" y="578" text-anchor="middle" ${FONT} font-size="44" fill="#fff6e4" stroke="#26272d" stroke-width="14" stroke-linejoin="round" paint-order="stroke">Sideways is a direction.</text>`)}
  </g></svg>`
