![Tiny Tarmac: Loose Ends. Little rally cars sliding round a sandy corner past beach huts and parasols, throwing up dust, with an amber one in front.](public/assets/img/og-image.jpg)

# Tiny Tarmac: Loose Ends

> **Sideways is a direction.**

[![Play Tiny Tarmac: Loose Ends](play-the-game.svg)](https://tiny-tarmac-loose-ends.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/tiny-tarmac/loose-ends/)

The tarmac runs out and the fun starts. Rally cars on sand, mud, snow and gravel, through streams and over crests, with a co-driver calling the corners. The further sideways you go, the more boost you get.

One of the Tiny Tarmac **Flat Out** games: racing games, set in the same small world as [Tiny Tarmac](https://games.trovster.com/tiny-tarmac/), with no parcels and no red truck.

## How to play

Start at the back, and finish in the top three to open the next track. **Going sideways fills the boost gauge**, and holding Boost empties it. Pull the handbrake while turning and the tail comes round. Deep mud and water slow you down, and ice barely turns you at all. Cars get dirty as they go, and water washes them clean. That's only for looks.

The card at the top is your co-driver: which way the next corner goes, how tight it is, from 1 (nearly a hairpin) to 6 (hardly there), and anything else in the way.

Choose a track and your rivals, then a car. Each has its own colour and its own number, from 00 to 99. Drag the turntable to turn the car round yourself.

| Track | | Laps |
| --- | --- | --- |
| 1. Bucket and Spade | Sand, beside the sea, at midday | 3 |
| 2. Stick in the Mud | Farm tracks in the rain, with deep mud | 3 |
| 3. Cold Shoulder | Snow and ice, at dusk | 3 |
| 4. Monte Carload | Tarmac, tight and twisty, round the casino and through a tunnel beside the harbour, at night | 3 |
| 5. Cross Purposes | A special stage on a race circuit, over and under its own bridge, at sunset | 3 |
| 6. Long Way Home | A time trial from one end to the other, mostly gravel, at dawn | – |

The first five have three stars each, for winning against three kinds of rival. A harder win earns the easier stars as well.

| Rivals | |
| --- | --- |
| **Polite** | Slower, and they wait for you if you fall behind |
| **Pushy** | Quicker, and they'll use a gap |
| **Rude** | Nearly as quick as you, and they'll make a gap |

Long Way Home is just you against the clock, and it's always open. Its three stars are for beating the Easy, Medium and Hard times: 1:18, 1:10 and 1:05.

| Car | |
| --- | --- |
| **Wellington** | Good at everything |
| **Crumpet** | Grips and gets away well, but has a lower top speed |
| **Gunther** | The fastest, and the worst in corners |
| **Bramble** | Slow to leave, with boost that lasts longer |

| | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← → or A D | Left thumb |
| Drive | ↑ or W | Drive |
| Brake and reverse | ↓ or S | Brake |
| Handbrake | Space | Skid |
| Boost | B | Boost |
| Back to the middle of the road | R | ↻ |
| Pause / mute | P or Escape / M | Buttons |

It runs offline once it has loaded, and can be added to a phone's home screen.

## Development

```bash
npm install
npm run dev          # http://localhost:5173/
npm test             # the tracks, the driving, the rivals, the rules, and the brand files
npm run build
npm run artwork      # icons, logo, artwork, social card and launch images: see docs/artwork.md
node tests/play.mjs  # the computer drives every track at every difficulty, and prints the times
```

`?track=5` starts a race straight away, with `&manners=3` to choose the rivals, and `?unlock` opens every track.

`src/game/Tracks.ts` has the tracks: a list of corners, each with a radius, and what the road is made of. `Track.ts` turns those into a road, with its crests, its bridge and its tunnel, and finds the quickest line along it. `Car.ts` is the driving, `Driver.ts` the rivals and `Race.ts` the rules, at a fixed 120 steps a second. None of those draw anything. `src/world/World.ts` builds the scenery round whichever track it is given, a few milliseconds at a time so that the menus stay smooth. `src/cars.ts` makes the cars, each from a handful of curves, and `Showroom.ts` draws the garage. Three.js, TypeScript and Vite; every model and sound is made in code.
