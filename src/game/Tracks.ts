/** A track is a closed loop of corners: [x, z, radius of the middle of the road], in metres, east and south. An open stage starts at the first and ends at the last. */
export type Corner = [x: number, z: number, radius: number]
export type Light = 'morning' | 'noon' | 'rain' | 'dusk' | 'night' | 'sunset' | 'dawn'
export type Area = [x0: number, z0: number, x1: number, z1: number]
export type Surface = 'tarmac' | 'gravel' | 'sand' | 'earth' | 'snow' | 'ice' | 'mud' | 'water'
/** What's beside the road. */
export type Look = 'forest' | 'beach' | 'farm' | 'winter' | 'circuit' | 'town' | 'village'

/**
 * What each surface does to a car. `grip` is a share of dry tarmac's, `loose` is how far the tail hangs out (0 to 1), and `drag`
 * is the share of its speed that a car loses each second.
 */
export const SURFACES: Record<Surface, { name: string; grip: number; loose: number; drag: number }> = {
  tarmac: { name: 'Tarmac', grip: 1, loose: 0.12, drag: 0 },
  gravel: { name: 'Gravel', grip: 0.86, loose: 0.65, drag: 0 },
  sand: { name: 'Sand', grip: 0.82, loose: 0.7, drag: 0.03 },
  earth: { name: 'Mud', grip: 0.8, loose: 0.7, drag: 0.02 },
  snow: { name: 'Snow', grip: 0.74, loose: 0.75, drag: 0 },
  ice: { name: 'Ice', grip: 0.6, loose: 0.95, drag: 0 },
  mud: { name: 'Deep mud', grip: 0.7, loose: 0.8, drag: 0.5 },
  water: { name: 'Water', grip: 0.78, loose: 0.4, drag: 0.75 },
}

export interface TrackDef {
  id: string; name: string
  light: Light
  laps: number
  /** From the middle of the road to its edge (m). */
  half: number
  /** The start line, from the first corner along the first straight (m). */
  start: number
  corners: Corner[]
  /** What most of the road is made of, and the parts that aren't, as shares of the lap. */
  surface: Surface
  zones?: [from: number, to: number, surface: Surface][]
  /** Where the road goes over a rise, as a share of the lap, how high that is (m), and how long (m). */
  crests?: [at: number, high: number, long: number][]
  /** The road crosses itself on a bridge, the first or the second time round. */
  bridge?: 'first' | 'second'
  /** Red and white kerbs, on a proper circuit. */
  kerbs?: boolean
  /** What's beside the road, from each share of the lap onwards. */
  looks: [from: number, look: Look][]
  water?: Area
  parks?: Area[]
  /** Not a lap but a road with two ends, driven alone against the clock. `times` are the times to beat (s), from easy to hard, and `splits` is the share of the time that has gone at each quarter. */
  open?: { times: [number, number, number]; splits: [number, number, number] }
}

export const TRACKS: TrackDef[] = [
  {
    id: 'loose-change', name: 'Loose Change', light: 'morning', laps: 3, half: 7.4, start: 88, surface: 'gravel', looks: [[0, 'forest']],
    corners: [[-128, 74, 26], [22, 88, 42], [104, 62, 20], [72, 14, 17], [134, -28, 22], [104, -92, 24], [22, -66, 34], [-26, -98, 24], [-62, -34, 20], [-134, -40, 24]],
    zones: [[0.315, 0.345, 'water'], [0.655, 0.7, 'mud'], [0.875, 0.9, 'water']], crests: [[0.108, 1.9, 28], [0.535, 1.6, 26]],
  },
  {
    id: 'bucket-and-spade', name: 'Bucket and Spade', light: 'noon', laps: 3, half: 8, start: 92, surface: 'sand', looks: [[0, 'beach']],
    corners: [[-176, 58, 24], [-30, 66, 60], [96, 50, 60], [178, 62, 22], [170, 4, 22], [92, -2, 26], [66, -58, 26], [-14, -60, 26], [-40, -8, 26], [-104, -16, 24], [-124, -66, 20], [-184, -54, 24]],
    zones: [[0.135, 0.165, 'water'], [0.245, 0.27, 'water'], [0.7, 0.74, 'mud']], crests: [[0.36, 1.9, 28], [0.525, 1.9, 28]], water: [-420, 80, 420, 260],
  },
  {
    id: 'stick-in-the-mud', name: 'Stick in the Mud', light: 'rain', laps: 3, half: 7.2, start: 84, surface: 'earth', looks: [[0, 'farm']],
    corners: [[-124, 78, 22], [10, 78, 18], [22, 30, 18], [84, 40, 20], [142, 82, 20], [150, -10, 24], [88, -42, 20], [96, -98, 20], [18, -96, 20], [-6, -40, 20], [-66, -52, 20], [-90, -100, 18], [-142, -84, 20], [-108, -4, 26]],
    zones: [[0.135, 0.17, 'mud'], [0.335, 0.375, 'mud'], [0.45, 0.475, 'water'], [0.66, 0.7, 'mud'], [0.875, 0.905, 'water']], crests: [[0.61, 1.6, 26]],
  },
  {
    id: 'cold-shoulder', name: 'Cold Shoulder', light: 'dusk', laps: 3, half: 7.6, start: 90, surface: 'snow', looks: [[0, 'winter']],
    corners: [[-140, 92, 26], [30, 92, 24], [58, 40, 24], [132, 48, 24], [150, -30, 26], [80, -46, 18], [102, -100, 20], [10, -112, 24], [-20, -46, 22], [-76, -40, 18], [-70, -102, 20], [-148, -100, 24], [-166, -10, 40]],
    zones: [[0.2, 0.235, 'ice'], [0.365, 0.4, 'ice'], [0.505, 0.53, 'water'], [0.765, 0.8, 'ice']], crests: [[0.44, 1.9, 28], [0.87, 1.9, 28]],
  },
  {
    id: 'monte-carload', name: 'Monte Carload', light: 'night', laps: 3, half: 6, start: 108, surface: 'tarmac', kerbs: true, looks: [[0, 'town']],
    corners: [[-172, 66, 18], [70, 66, 30], [148, 40, 20], [150, -14, 17], [96, -22, 15], [92, -58, 15], [152, -66, 15], [150, -108, 17], [36, -108, 18], [30, -30, 17], [-34, -22, 16], [-44, -86, 15], [-88, -86, 14], [-92, -12, 16], [-176, -4, 18]],
    water: [-330, 82, 330, 190], parks: [[-20, 0, 80, 46]],
  },
  {
    id: 'cross-purposes', name: 'Cross Purposes', light: 'sunset', laps: 3, half: 7.6, start: 100, surface: 'tarmac', kerbs: true, bridge: 'second', looks: [[0, 'circuit']],
    corners: [[-172, 74, 28], [-34, 74, 44], [58, -62, 40], [150, -80, 26], [172, 10, 26], [138, 74, 26], [58, 74, 34], [-56, -74, 34], [-146, -84, 26], [-184, -10, 34]],
    zones: [[0.13, 0.4, 'gravel'], [0.445, 0.475, 'water'], [0.76, 0.93, 'gravel']], crests: [[0.185, 1.9, 28]],
  },
  {
    id: 'long-way-home', name: 'Long Way Home', light: 'dawn', laps: 1, half: 6.8, start: 46, surface: 'gravel', looks: [[0, 'winter'], [0.25, 'forest'], [0.55, 'farm'], [0.8, 'village']],
    corners: [[-330, -230, 0], [-190, -230, 26], [-170, -160, 22], [-262, -132, 16], [-238, -84, 18], [-120, -108, 30], [-90, -196, 26], [10, -210, 28], [34, -120, 28], [-40, -66, 22], [-20, -4, 24], [70, -30, 28], [120, -120, 30], [208, -110, 26], [204, -20, 24], [120, 30, 26], [128, 96, 22], [36, 92, 26], [-20, 60, 24], [-96, 72, 22], [-92, 140, 24], [30, 168, 40], [220, 168, 0]],
    zones: [[0, 0.09, 'snow'], [0.09, 0.115, 'ice'], [0.115, 0.25, 'snow'], [0.345, 0.36, 'water'], [0.55, 0.6, 'earth'], [0.6, 0.62, 'mud'], [0.62, 0.7, 'earth'], [0.7, 0.715, 'water'], [0.715, 0.8, 'earth'], [0.8, 1, 'tarmac']],
    crests: [[0.29, 1.9, 28], [0.47, 1.9, 28], [0.66, 1.6, 26]],
    open: { times: [78, 70, 65], splits: [0.25, 0.5, 0.75] },
  },
]
/** The events with rivals. The last one is just you and a stopwatch. */
export const RACES = TRACKS.filter(t => !t.open).length
