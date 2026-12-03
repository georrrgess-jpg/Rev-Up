// Rev Up 1.29 "Apex" — the Apex Frontier: a late-game district of harder races on four new locations (a dam crest in a
// gorge, a volcanic caldera, a frozen lake under the aurora and an orbital launch complex at night), the five unlock
// races of the Apex cars (`ax-zenith` … `ax-helion`, chained after the Vortex RS), a three-round series, two bosses and
// thirty-four new rivals. Pure data with type-only imports, spread into TRACKS, RIVALS, EVENTS and RIVAL_PACE
// (data/tables.ts), as data/moreRaces.ts is.
//
// Pacing: side races for an Uprated garage. Each event needs a car Uprated to at least T12–T15 (`requires.cap`), so the
// reference builds are real; they never gate the main ladder, and the side-race rules of data/moreRaces.ts apply (the
// pick takes one only when it is the unlock race of a car you are chasing; away earnings and jobs ignore them).
// Difficulty: every field is calibrated (tests/apex-races.test.ts, heat neutral) so a clean, boosted run on a strong
// build of the right car wins most seeds but not every one, and missed shifts or no boost lose even on that build.
// Each location asks for something different: top speed on the dam, grip and boosts in the caldera, flow on the ice,
// mid-speed corners at the gantries, the launch on the crawlerway.
import type { RaceEvent, Rival, Track } from './tables';

/** Track ids added by this file (cast so the shared union in tables.ts stays as it is). */
export type ApexTrackId = 'ironwall' | 'caldera' | 'icerun' | 'gantry' | 'crawler';
const T = (id: string) => id as unknown as Track['id'];
const pay = (cash: number[], rep: number[], crates: number[]) => ({ cash, rep, crates });
const flat = (n: number) => [n, n, n, n];

// ---------------------------------------------------------------- courses (the Apex Frontier)

export const APEX_TRACKS: Record<ApexTrackId, Track> = {
  ironwall: {
    id: T('ironwall'), name: 'Ironwall Dam', district: 'apex', theme: 'summit',
    course: 'Dam crest · two kilometre-long straights, one gentle kink', favours: 'Top speed: tall gears and a car that keeps pulling',
    segments: [
      { type: 'launch', length: 90 },
      { type: 'highway', length: 920, window: [0.06, 0.3] },
      { type: 'hwbend', length: 160, radius: 900 },
      { type: 'highway', length: 900, window: [0.05, 0.3] },
    ],
  },
  caldera: {
    id: T('caldera'), name: 'Emberfall Caldera', district: 'apex', theme: 'night',
    course: 'Crater rim · three tight bends round the lava lake, four boost zones', favours: 'Grip, and a big boost out of every bend',
    segments: [
      { type: 'launch', length: 70 },
      { type: 'straight', length: 150, window: [0.04, 0.42] },
      { type: 'bend', length: 55, radius: 30 },
      { type: 'straight', length: 160, window: [0.04, 0.42] },
      { type: 'bend', length: 50, radius: 24 },
      { type: 'highway', length: 240, window: [0.05, 0.4] },
      { type: 'bend', length: 55, radius: 32 },
      { type: 'straight', length: 170, window: [0.04, 0.42] },
    ],
  },
  icerun: {
    id: T('icerun'), name: 'Frostline Ice Road', district: 'apex', theme: 'night',
    course: 'Ice road · long and flowing, three fast sweepers over a frozen lake', favours: 'Smooth power and nerve through the sweepers',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'highway', length: 320, window: [0.08, 0.38] },
      { type: 'hwbend', length: 170, radius: 120 },
      { type: 'highway', length: 260, window: [0.06, 0.38] },
      { type: 'hwbend', length: 150, radius: 70 },
      { type: 'straight', length: 160 },
      { type: 'hwbend', length: 140, radius: 140 },
      { type: 'highway', length: 300, window: [0.06, 0.36] },
    ],
  },
  gantry: {
    id: T('gantry'), name: 'Starward Gantry Loop', district: 'apex', theme: 'night',
    course: 'Service roads round the pads · fast straights between three mid-speed bends', favours: 'Grip and top speed together: brake late, exit fast',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'highway', length: 260, window: [0.06, 0.4] },
      { type: 'bend', length: 55, radius: 45 },
      { type: 'highway', length: 240, window: [0.05, 0.4] },
      { type: 'bend', length: 50, radius: 38 },
      { type: 'highway', length: 220, window: [0.05, 0.4] },
      { type: 'bend', length: 55, radius: 55 },
      { type: 'straight', length: 170, window: [0.04, 0.4] },
    ],
  },
  crawler: {
    id: T('crawler'), name: 'Starward Crawlerway', district: 'apex', theme: 'night',
    course: 'Crawlerway drag · a 260 m standing start, one rolling bend, then flat out to the pad', favours: 'The launch, then midrange shove out of the bend',
    segments: [
      { type: 'launch', length: 260 },
      { type: 'straight', length: 160, window: [0.05, 0.45] },
      { type: 'hwbend', length: 120, radius: 110 },
      { type: 'highway', length: 380, window: [0.05, 0.38] },
    ],
  },
};

// ---------------------------------------------------------------- rivals

/** New rivals, a field for each new event. Stats are base pace (about a T13 build of their car); APEX_PACE scales each field. */
export const APEX_RIVALS: Record<string, Rival> = {
  // ---- Crest Line (the Zenith's race: Ironwall Dam)
  ax_halvard: { id: 'ax_halvard', name: 'Halvard Brekke', car: 'nocturne', paint: '#2b3440', line: 'Dam engineer. Knows the crest is exactly 1,840 metres, and has driven every one of them flat.', stats: { top: 114.4, accel: 24.6, grip: 3.22 } },
  ax_odalys: { id: 'ax_odalys', name: 'Odalys Ferrer', car: 'tempest', look: 'nx-volt', paint: '#e8f0f2', line: 'Record hunter. Tapes over every seam on her car to save one tenth of a mile an hour.', stats: { top: 103.6, accel: 22.1, grip: 3.42 } },
  ax_bruno: { id: 'ax_bruno', name: 'Bruno Castellar', car: 'stiletto', paint: '#8a1c24', line: 'Long tail, long gears, long lunches. Turns up late and still leaves early.', stats: { top: 100.6, accel: 20.2, grip: 3.3 } },
  // ---- Ember Sprint (Emberfall Caldera)
  ax_keoni: { id: 'ax_keoni', name: 'Keoni Kahale', car: 'vortex', paint: '#d84315', line: 'Grew up on the volcano’s flank. Calls the lava lake “the warm bit”.', stats: { top: 100.8, accel: 20.9, grip: 3.84 } },
  ax_sabine: { id: 'ax_sabine', name: 'Sabine Aubry', car: 'vireo', look: 'rv-corsair', paint: '#f4ede1', line: 'Volcanologist. Takes rock samples between rounds and lap times during them.', stats: { top: 94.0, accel: 20.3, grip: 3.74 } },
  ax_dmitri: { id: 'ax_dmitri', name: 'Dmitri Volkov', car: 'corsair', paint: '#3d3d3d', line: 'Drives with the windows down to hear the V12 over the rumble. Ash in his hair, always.', stats: { top: 100.2, accel: 22.2, grip: 3.57 } },
  // ---- Black Glass (the Obsidian's race: Emberfall Caldera)
  ax_nyra: { id: 'ax_nyra', name: 'Nyra Okafor-Lind', car: 'zephyr', paint: '#101014', line: 'Electric, silent and matte black. You hear her tyres before you see her.', stats: { top: 105.9, accel: 26.0, grip: 3.62 } },
  ax_teodor: { id: 'ax_teodor', name: 'Teodor Ruskin', car: 'vortex', paint: '#7b1fa2', line: 'Polishes his wing before every race. The wing is the only polished thing he owns.', stats: { top: 101.0, accel: 20.8, grip: 3.85 } },
  ax_ines: { id: 'ax_ines', name: 'Inès Garrigue', car: 'raijin', paint: '#c62828', line: 'Hybrid tuner who maps the battery to the boost zones. All four of them.', stats: { top: 93.2, accel: 19.6, grip: 3.18 } },
  // ---- Cinder King (boss duel: Emberfall Caldera)
  ax_cinder: { id: 'ax_cinder', name: 'Ruslan “Cinder” Vasko', car: 'vortex', paint: '#1b1b1b', line: 'Owns the only road into the caldera and charges a toll in lap times. Nobody has paid him in full.', stats: { top: 102.0, accel: 21.4, grip: 3.9 }, boss: true },
  // ---- Northern Lights (the Aurora's race: Frostline Ice Road)
  ax_sigrid: { id: 'ax_sigrid', name: 'Sigrid Aalto', car: 'corsair', paint: '#4dd0e1', line: 'Ice-road trucker on weekdays. On Sundays she drives the same road in something louder.', stats: { top: 100.4, accel: 22.3, grip: 3.58 } },
  ax_pavo: { id: 'ax_pavo', name: 'Pavo Lindqvist', car: 'sovereign', look: 'rv-kade', paint: '#263238', line: 'Studs on his tyres, a thermos on the dash and no idea what the word cold means.', stats: { top: 102.2, accel: 21.7, grip: 3.38 } },
  ax_marit: { id: 'ax_marit', name: 'Marit Solberg', car: 'tempest', paint: '#e1f5fe', line: 'Aurora photographer. Leaves the camera running on the dash and still beats the light.', stats: { top: 103.2, accel: 22.2, grip: 3.44 } },
  // ---- Whiteout (Frostline Ice Road)
  ax_jokull: { id: 'ax_jokull', name: 'Jökull Arnason', car: 'nocturne', paint: '#eceff1', line: 'Drives into snowstorms on purpose. Says the white makes the road shorter.', stats: { top: 114.0, accel: 24.7, grip: 3.24 } },
  ax_yuki: { id: 'ax_yuki', name: 'Yuki Hanamura', car: 'zephyr', paint: '#b3e5fc', line: 'Raced on frozen lakes since she was nine. The ice has never once surprised her.', stats: { top: 106.0, accel: 26.1, grip: 3.6 } },
  ax_ansel: { id: 'ax_ansel', name: 'Ansel Grieg', car: 'meridian', paint: '#5d4037', line: 'Runs the research station’s supply route. Delivers the post on time and the trophies home.', stats: { top: 101.2, accel: 20.5, grip: 3.3 } },
  // ---- Frontier Cup (three rounds: the same three all season)
  ax_rowan: { id: 'ax_rowan', name: 'Rowan Achebe', car: 'tempest', paint: '#ffb300', line: 'The Cup’s reigning champion. Wears the number one and drives like it is borrowed.', stats: { top: 103.4, accel: 22.3, grip: 3.44 } },
  ax_elske: { id: 'ax_elske', name: 'Elske van Dijk', car: 'corsair', paint: '#00c853', line: 'Second three years running. Has decided this is the year, again.', stats: { top: 100.4, accel: 22.2, grip: 3.58 } },
  ax_tiago: { id: 'ax_tiago', name: 'Tiago Moura', car: 'nocturne', paint: '#0d47a1', line: 'Rookie with a rich uncle and a W16. Learns fast, brakes late, apologises never.', stats: { top: 114.2, accel: 24.7, grip: 3.24 } },
  // ---- Countdown (the Tachyon's race: Starward Gantry Loop)
  ax_lena: { id: 'ax_lena', name: 'Lena Voss', car: 'vortex', paint: '#eeeeee', line: 'Flight-test engineer. Calls every corner a manoeuvre and every straight a burn.', stats: { top: 100.9, accel: 20.9, grip: 3.84 } },
  ax_caspian: { id: 'ax_caspian', name: 'Caspian Reyes', car: 'tempest', look: 'nx-volt', paint: '#1e88e5', line: 'Launch controller. Counts down from ten before every start, out loud.', stats: { top: 103.3, accel: 22.4, grip: 3.43 } },
  ax_oona: { id: 'ax_oona', name: 'Oona Fitzgerald', car: 'corsair', paint: '#ff6f00', line: 'Pad crew by day. Knows where the service road is still wet from the deluge test.', stats: { top: 100.3, accel: 22.3, grip: 3.57 } },
  // ---- T-Minus Drag (Starward Crawlerway)
  ax_bogdan: { id: 'ax_bogdan', name: 'Bogdan Ilić', car: 'sovereign', look: 'rv-kade', paint: '#fdd835', line: 'Four motors and a parachute he has never had to use. Wants to.', stats: { top: 102.0, accel: 21.9, grip: 3.37 } },
  ax_amaya: { id: 'ax_amaya', name: 'Amaya Quispe', car: 'raijin', paint: '#ffffff', line: 'Hybrid launch specialist. Has never once lost the first sixty metres.', stats: { top: 93.4, accel: 19.8, grip: 3.17 } },
  ax_fitz: { id: 'ax_fitz', name: 'Fitz Harrow', car: 'spectre', paint: '#e53935', line: 'Drives a 1980s wedge with a modern heart. The pop-up lamps go up at the green.', stats: { top: 94.6, accel: 19.5, grip: 3.14 } },
  // ---- Floodgate Run (Ironwall Dam)
  ax_wynn: { id: 'ax_wynn', name: 'Wynn Calder', car: 'nocturne', paint: '#37474f', line: 'Opens the floodgates at noon and races the water down the gorge. The water has not won yet.', stats: { top: 114.3, accel: 24.8, grip: 3.24 } },
  ax_greer: { id: 'ax_greer', name: 'Greer Mbeki', car: 'zephyr', paint: '#26c6da', line: 'Runs the turbine hall. Charges her car off the dam and talks to it like a colleague.', stats: { top: 106.2, accel: 26.0, grip: 3.62 } },
  ax_lucan: { id: 'ax_lucan', name: 'Lucan Hale', car: 'stiletto', paint: '#f5f5f5', line: 'Long-tail purist. Measures his slipstream with a ribbon taped to the mirror.', stats: { top: 100.4, accel: 20.3, grip: 3.31 } },
  // ---- Ignition (the Helion's race: Starward Crawlerway, a boss)
  ax_kofi: { id: 'ax_kofi', name: 'Kofi Asante-Berg', car: 'tempest', paint: '#f57f17', line: 'Range safety officer. Will not start until everything is green, then will not lift.', stats: { top: 103.4, accel: 22.4, grip: 3.44 } },
  ax_ilona: { id: 'ax_ilona', name: 'Ilona Szép', car: 'zephyr', paint: '#d500f9', line: 'Mission control’s fastest typist and second-fastest driver. She has a plan to fix that.', stats: { top: 106.1, accel: 26.1, grip: 3.62 } },
  ax_solenne: { id: 'ax_solenne', name: 'Solenne “Sunchaser” Marchal', car: 'nocturne', paint: '#ffca28', line: 'Has watched forty launches from the crawlerway, and beaten every rocket to the end of it.', stats: { top: 115.0, accel: 25.0, grip: 3.28 }, boss: true },
  // ---- Eclipse (Starward Gantry Loop, after the Helion)
  ax_vesper: { id: 'ax_vesper', name: 'Vesper Lindgren', car: 'vortex', paint: '#000000', line: 'Races only during the blackout before a night launch. Lights off, wing up.', stats: { top: 101.2, accel: 21.0, grip: 3.86 } },
  ax_arjun: { id: 'ax_arjun', name: 'Arjun Mehta', car: 'zephyr', paint: '#304ffe', line: 'Writes guidance software. Drives the gantry loop to the same line, to the centimetre.', stats: { top: 106.3, accel: 26.2, grip: 3.62 } },
  ax_noor: { id: 'ax_noor', name: 'Noor Haddad-Kim', car: 'corsair', paint: '#7c4dff', line: 'Was second at Ignition by a bumper. Has spent every night since on the gantry roads.', stats: { top: 100.6, accel: 22.4, grip: 3.6 } },
};

// ---------------------------------------------------------------- boss paints

/** The paints the two Apex bosses give (any car can wear them once won; registered with the blueprint finishes). */
export const APEX_FINISHES = [
  { name: 'Cinder Basalt', paint: '#2a2220' },
  { name: 'Sunchaser Gold', paint: '#f2b632' },
];

// ---------------------------------------------------------------- events

export const APEX_EVENTS: RaceEvent[] = [
  // ================= Ironwall Dam: the way in (the Zenith's race)
  {
    id: 'ax-zenith', name: 'Crest Line', district: 'apex', track: T('ironwall'), rivals: ['ax_halvard', 'ax_odalys', 'ax_bruno'],
    payout: pay([5500, 3850, 2850, 2100], [260, 182, 130, 97], [5, 3, 2, 1]), firstClear: { cash: 12000, crates: 6 },
    requires: { car: 'vortex', cap: 12 }, rivalShift: 'clean',
    blurb: 'Apex Frontier I: two kilometres along the top of the Ironwall Dam, with the spillway roaring below. A W16, an electric record-hunter and a long-tail. Win it for the road to the Zenith.',
  },
  {
    id: 'ax-dam-trap', name: 'Spillway Speed Trap', district: 'apex', track: T('ironwall'), rivals: [],
    payout: pay(flat(2400), flat(90), flat(2)), firstClear: { cash: 8000, crates: 4 },
    requires: { cap: 12, afterWin: 'ax-zenith' }, speedTrap: { bronze: 395, silver: 405, gold: 415 },
    blurb: 'A gate at the far abutment, after nearly two kilometres of dam. Pure top speed: tall gears, a late boost and nothing left in reserve.',
  },
  // ================= Emberfall Caldera: grip and boosts (the Obsidian's race)
  {
    id: 'ax-ember', name: 'Ember Sprint', district: 'apex', track: T('caldera'), rivals: ['ax_keoni', 'ax_sabine', 'ax_dmitri'],
    payout: pay([5200, 3650, 2700, 2000], [240, 168, 120, 90], [4, 3, 2, 1]), firstClear: { cash: 10000, crates: 5 },
    requires: { cap: 12, afterWin: 'ax-zenith' }, rivalShift: 'clean',
    blurb: 'Round the crater rim with the lava lake glowing below: a Vortex, a targa Vireo and a V12. Three tight bends and a boost out of each.',
  },
  {
    id: 'ax-obsidian', name: 'Black Glass', district: 'apex', track: T('caldera'), rivals: ['ax_nyra', 'ax_teodor', 'ax_ines'],
    payout: pay([6200, 4350, 3200, 2400], [280, 196, 140, 105], [5, 3, 2, 1]), firstClear: { cash: 14000, crates: 6 },
    requires: { cap: 12, afterWin: 'ax-zenith' }, rivalShift: 'clean',
    blurb: 'Apex Frontier II: the caldera rim on a black-glass road, four boost zones and three hairpins. Every Perfect boost counts. Win it for the road to the Obsidian.',
  },
  {
    id: 'ax-caldera-ta', name: 'Caldera Time Attack', district: 'apex', track: T('caldera'), rivals: [],
    payout: pay(flat(2200), flat(80), flat(2)), firstClear: { cash: 6000, crates: 4 },
    requires: { cap: 12, afterWin: 'ax-obsidian' }, timeAttack: { bronze: 19.85, silver: 19.5, gold: 19.15 },
    blurb: 'A solo lap of the crater rim against the clock. Every exit clean, every boost Perfect: gold leaves no room for a single slip.',
  },
  {
    id: 'ax-cinder', name: 'Cinder King', district: 'apex', track: T('caldera'), rivals: ['ax_cinder'],
    payout: pay([7000, 2400, 0, 0], [300, 100, 0, 0], [5, 2, 0, 0]), firstClear: { cash: 0, crates: 0 },
    requires: { cap: 13, afterWin: 'ax-obsidian' }, rivalShift: 'clean',
    boss: { rival: 'ax_cinder', reward: { cash: 30000, crates: 8, blueprint: 'Cinder Basalt', badge: 'Cinder King' } },
    blurb: 'One on one with Ruslan Vasko, who owns the only road into the caldera. His Vortex has more grip than the rock it sits on.',
  },
  // ================= Frostline Ice Road: flow (the Aurora's race) and the Frontier Cup
  {
    id: 'ax-aurora', name: 'Northern Lights', district: 'apex', track: T('icerun'), rivals: ['ax_sigrid', 'ax_pavo', 'ax_marit'],
    payout: pay([7000, 4900, 3600, 2700], [310, 217, 155, 116], [5, 3, 2, 1]), firstClear: { cash: 16000, crates: 6 },
    requires: { cap: 13, afterWin: 'ax-obsidian' }, rivalShift: 'clean',
    blurb: 'Apex Frontier III: across a frozen lake at midnight with the aurora overhead. Three fast sweepers; smooth power wins. Win it for the road to the Aurora.',
  },
  {
    id: 'ax-whiteout', name: 'Whiteout', district: 'apex', track: T('icerun'), rivals: ['ax_jokull', 'ax_yuki', 'ax_ansel'],
    payout: pay([6600, 4600, 3400, 2500], [290, 203, 145, 108], [5, 3, 2, 1]), firstClear: { cash: 12000, crates: 5 },
    requires: { cap: 13, afterWin: 'ax-aurora' }, rivalShift: 'clean',
    blurb: 'The ice road again, in a snowstorm: a W16, an ice-lake veteran and the station’s post run. Commit to the sweepers or lose them.',
  },
  {
    id: 'ax-cup-1', name: 'Frontier Cup · Ice', district: 'apex', track: T('icerun'), rivals: ['ax_rowan', 'ax_elske', 'ax_tiago'],
    series: { id: 'frontier', name: 'Frontier Cup', round: 1, of: 3 },
    payout: pay([6400, 4500, 3300, 2450], [280, 196, 140, 105], [4, 3, 2, 1]), firstClear: { cash: 10000, crates: 5 },
    requires: { cap: 13, afterWin: 'ax-aurora' }, rivalShift: 'clean',
    blurb: 'Round 1 of the Frontier Cup: the champion, the eternal runner-up and a rookie with a W16, on the ice road.',
  },
  {
    id: 'ax-cup-2', name: 'Frontier Cup · Dam', district: 'apex', track: T('ironwall'), rivals: ['ax_tiago', 'ax_rowan', 'ax_elske'],
    series: { id: 'frontier', name: 'Frontier Cup', round: 2, of: 3 },
    payout: pay([6800, 4750, 3500, 2600], [295, 206, 148, 110], [4, 3, 2, 1]), firstClear: { cash: 11000, crates: 5 },
    requires: { cap: 13, afterWin: 'ax-cup-1' }, rivalShift: 'clean',
    blurb: 'Round 2: the Ironwall crest, flat out for two kilometres. The rookie’s W16 is at home here.',
  },
  {
    id: 'ax-cup-3', name: 'Frontier Cup · Gantries', district: 'apex', track: T('gantry'), rivals: ['ax_elske', 'ax_tiago', 'ax_rowan'],
    series: { id: 'frontier', name: 'Frontier Cup', round: 3, of: 3 }, trophy: 'Frontier Cup',
    payout: pay([7400, 5200, 3800, 2850], [320, 224, 160, 120], [5, 3, 2, 1]), firstClear: { cash: 13000, crates: 6 },
    requires: { cap: 13, afterWin: 'ax-cup-2' }, rivalShift: 'clean',
    blurb: 'The final round at the launch complex, under the searchlights. Win it for the Frontier Cup.',
  },
  // ================= Starward launch complex: corners at speed (the Tachyon's race), the launch (the Helion's)
  {
    id: 'ax-tachyon', name: 'Countdown', district: 'apex', track: T('gantry'), rivals: ['ax_lena', 'ax_caspian', 'ax_oona'],
    payout: pay([7800, 5450, 4000, 3000], [330, 231, 165, 124], [5, 3, 2, 1]), firstClear: { cash: 18000, crates: 6 },
    requires: { cap: 13, afterWin: 'ax-aurora' }, rivalShift: 'clean',
    blurb: 'Apex Frontier IV: the service roads between the launch pads at night. Fast straights, three mid-speed bends: brake late, exit fast. Win it for the road to the Tachyon.',
  },
  {
    id: 'ax-tminus', name: 'T-Minus Drag', district: 'apex', track: T('crawler'), rivals: ['ax_bogdan', 'ax_amaya', 'ax_fitz'],
    payout: pay([7200, 5050, 3700, 2750], [300, 210, 150, 112], [5, 3, 2, 1]), firstClear: { cash: 12000, crates: 5 },
    requires: { cap: 14, afterWin: 'ax-tachyon' }, rivalShift: 'clean',
    blurb: 'A 260 m standing start down the crawlerway against a four-motor launcher, a hybrid and a turbo wedge. Miss the launch and it is over.',
  },
  {
    id: 'ax-floodgate', name: 'Floodgate Run', district: 'apex', track: T('ironwall'), rivals: ['ax_wynn', 'ax_greer', 'ax_lucan'],
    payout: pay([7600, 5300, 3900, 2900], [315, 220, 158, 118], [5, 3, 2, 1]), firstClear: { cash: 13000, crates: 5 },
    requires: { cap: 14, afterWin: 'ax-tachyon' }, rivalShift: 'clean',
    blurb: 'The dam crest at noon with the floodgates open, against the gatekeeper’s W16, the turbine hall’s electric car and a long-tail.',
  },
  {
    id: 'ax-helion', name: 'Ignition', district: 'apex', track: T('crawler'), rivals: ['ax_kofi', 'ax_ilona', 'ax_solenne'],
    payout: pay([8800, 6150, 4500, 3350], [360, 252, 180, 135], [6, 4, 2, 1]), firstClear: { cash: 0, crates: 0 },
    requires: { cap: 14, afterWin: 'ax-tachyon' }, rivalShift: 'clean',
    boss: { rival: 'ax_solenne', reward: { cash: 60000, crates: 10, blueprint: 'Sunchaser Gold', badge: 'Apex Frontier' } },
    blurb: 'Apex Frontier V: the crawlerway at launch hour, against Solenne Marchal, who has beaten every rocket to the pad. Beat her for the road to the Helion.',
  },
  {
    id: 'ax-eclipse', name: 'Eclipse', district: 'apex', track: T('gantry'), rivals: ['ax_vesper', 'ax_arjun', 'ax_noor'],
    payout: pay([9200, 6450, 4700, 3500], [370, 259, 185, 139], [6, 4, 2, 1]), firstClear: { cash: 15000, crates: 6 },
    requires: { cap: 15, afterWin: 'ax-helion' }, rivalShift: 'clean',
    blurb: 'The gantry loop in the blackout before a night launch, against the three fastest drivers the frontier has. The hardest race in the game.',
  },
];

/** The five Apex car unlock races, in campaign order (each car's `unlock.event`). */
export const APEX_UNLOCK_EVENTS = ['ax-zenith', 'ax-obsidian', 'ax-aurora', 'ax-tachyon', 'ax-helion'] as const;

/** Where each Apex event sits in the campaign order of the race list (after the Neon Skyline's stage). */
export const APEX_AFTER: Record<string, string> = Object.fromEntries(APEX_EVENTS.map((e) => [e.id, 'launch-final']));

/** Rival pace per Apex event (spread into RIVAL_PACE; measured at heat neutral in tests/apex-races.test.ts with PROBE=1). */
// 1.36 every Apex field 5% slower (players with their best car and parts were still losing them)
export const APEX_PACE: Record<string, number> = {
  'ax-zenith': 1.033,
  'ax-ember': 1.007,
  'ax-obsidian': 1.010,
  'ax-cinder': 1.020,
  'ax-aurora': 1.037,
  'ax-whiteout': 1.059,
  'ax-cup-1': 1.042,
  'ax-cup-2': 1.054,
  'ax-cup-3': 1.045,
  'ax-tachyon': 1.049,
  'ax-tminus': 1.055,
  'ax-floodgate': 1.076,
  'ax-helion': 1.012,
  'ax-eclipse': 1.096,
};

export const APEX_IDS: ReadonlySet<string> = new Set(APEX_EVENTS.map((e) => e.id));
