// Rev Up 1.23 "Supercar Six" — more races with unique opponents: thirty side events across the whole game (Scrapyard
// to the new Neon Skyline chapter), each with its own field of new named rivals, two new night courses, five new
// rival bosses, and the six supercar unlock races (`sx-spectre` … `sx-vortex`, in that order, after the Tempest).
// Pure data with type-only imports, spread into TRACKS, RIVALS, EVENTS and RIVAL_PACE (data/tables.ts), as
// data/circuit.ts and data/beyond.ts are.
//
// Pacing: these are side races. They open beside the main route (a car owned, a rival beaten, a round won), never
// gate the main ladder, and the one-tap recommendation only picks them when one of them is the unlock race of a car
// you are chasing (core/progression.recommendedEvent), so the opening and midgame pace is unchanged. Purses sit at or
// under the best main race of their stage; away earnings and jobs keep reading the main route (stagePurse).
// Rival pace per event (MORE_PACE) is calibrated in tests/more-races.test.ts on each event's reference build.
import type { RaceEvent, Rival, Track } from './tables';
import { APEX_AFTER, APEX_EVENTS, APEX_FINISHES } from './apex'; // 1.29: the Apex Frontier's side races share these rules

/** Track ids added by this file (cast so the shared union in tables.ts stays as it is). */
export type MoreTrackId = 'overpass' | 'docklands';
const T = (id: string) => id as unknown as Track['id'];
const pay = (cash: number[], rep: number[], crates: number[]) => ({ cash, rep, crates });
const flat = (n: number) => [n, n, n, n];

// ---------------------------------------------------------------- courses (the Neon Skyline)

/** Two night courses for the Supercar Six chapter: a fast elevated expressway and a tight container-port circuit. */
export const MORE_TRACKS: Record<MoreTrackId, Track> = {
  overpass: {
    id: T('overpass'), name: 'Neon Overpass', district: 'neon', theme: 'night',
    course: 'Elevated expressway · two long straights, one tight interchange', favours: 'Top speed, then brakes and grip at the interchange',
    segments: [
      { type: 'launch', length: 90 },
      { type: 'highway', length: 420, window: [0.1, 0.38] },
      { type: 'hwbend', length: 160, radius: 480 },
      { type: 'highway', length: 360, window: [0.08, 0.36] },
      { type: 'bend', length: 60, radius: 45 },
      { type: 'highway', length: 300, window: [0.08, 0.4] },
    ],
  },
  docklands: {
    id: T('docklands'), name: 'Docklands Circuit', district: 'neon', theme: 'night',
    course: 'Street circuit · four corners between the container stacks', favours: 'Grip and a clean exit from every corner',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'straight', length: 130, window: [0.06, 0.42] },
      { type: 'bend', length: 50, radius: 28 },
      { type: 'straight', length: 150, window: [0.06, 0.42] },
      { type: 'bend', length: 55, radius: 36 },
      { type: 'highway', length: 220, window: [0.08, 0.4] },
      { type: 'bend', length: 45, radius: 24 },
      { type: 'straight', length: 170, window: [0.05, 0.4] },
    ],
  },
};

// ---------------------------------------------------------------- rivals

/** New rivals, a field for each new event. Stats are base pace; MORE_PACE scales each event's field. */
export const MORE_RIVALS: Record<string, Rival> = {
  // ---- Tin Can Derby (Scrapyard, the Corsa Rojo's first days)
  sx_kiko: { id: 'sx_kiko', name: 'Kiko Arata', car: 'junker', look: 'nx-kei', paint: '#f2d24a', line: 'Delivers noodles in a kei car with a top speed of “enough”. Corners on two wheels out of habit.', stats: { top: 32.0, accel: 4.4, grip: 0.8 } },
  sx_bertie: { id: 'sx_bertie', name: 'Bertie Muldoon', car: 'junker', look: 'rv-brava', paint: '#7e9c6a', line: 'Seventy-one years old. Has never once used the brake pedal in anger.', stats: { top: 32.4, accel: 4.3, grip: 0.78 } },
  sx_nan: { id: 'sx_nan', name: 'Nan Whitlow', car: 'junker', look: 'rv-mote', paint: '#e36f8a', line: 'Bought her Mote with bingo winnings. Wants the next jackpot.', stats: { top: 31.6, accel: 4.5, grip: 0.82 } },
  // ---- Haybale Drag (Scrapyard strip, after Rusty Ray)
  sx_clem: { id: 'sx_clem', name: 'Clem Haddock', car: 'beater', look: 'nx-pickup', paint: '#c8a35a', line: 'Farmer. Drags hay bales on weekdays and the quarter mile on Sundays.', stats: { top: 34.0, accel: 5.3, grip: 0.82 } },
  sx_rosa: { id: 'sx_rosa', name: 'Rosa Quintero', car: 'beater', look: 'rv-dray', paint: '#2f6f9f', line: 'Parcel courier. Paid by the drop, so she never lifts.', stats: { top: 34.6, accel: 5.0, grip: 0.84 } },
  sx_wally: { id: 'sx_wally', name: 'Wally Fenn', car: 'beater', look: 'rv-haulmark', paint: '#5a4632', line: 'Hauls scrap to the crusher and races whoever is in the queue.', stats: { top: 33.6, accel: 5.2, grip: 0.8 } },
  // ---- School Run (Foundry Circuit, the Vexa GTi)
  sx_greta: { id: 'sx_greta', name: 'Greta Lindholm', car: 'hothatch', look: 'nx-wagon', paint: '#3a5f8f', line: 'Two kids, one dog, a turbo estate. Late for the school bell again.', stats: { top: 38.8, accel: 5.9, grip: 0.95 } },
  sx_pom: { id: 'sx_pom', name: 'Pom Achterberg', car: 'hothatch', look: 'rv-lark', paint: '#d9452b', line: 'Folds the roof down in every weather. Says the wind helps.', stats: { top: 38.2, accel: 5.8, grip: 0.98 } },
  sx_devi: { id: 'sx_devi', name: 'Devika Rao', car: 'hothatch', look: 'rv-vanta', paint: '#6b3fa0', line: 'Driving instructor, off the clock. Mirror, signal, overtake.', stats: { top: 39.2, accel: 6.0, grip: 0.93 } },
  // ---- Penny Cup (stock T3, any car)
  sx_hattie: { id: 'sx_hattie', name: 'Hattie Brook', car: 'hothatch', paint: '#9cc4b2', line: 'Saved for her Vexa one penny at a time. Races it like she is still saving.', stats: { top: 38.4, accel: 5.6, grip: 0.95 } },
  sx_sami: { id: 'sx_sami', name: 'Sami Ruel', car: 'beater', paint: '#d6b23a', line: 'Runs a corner shop, and a Corsa on the cheapest tyres in town.', stats: { top: 38.0, accel: 5.7, grip: 0.93 } },
  sx_otti: { id: 'sx_otti', name: 'Ottoline Prys', car: 'scamp', paint: '#e24a3b', line: 'Rally-school dropout. Kept the hatch, lost the co-driver.', stats: { top: 37.6, accel: 5.8, grip: 0.97 } },
  // ---- Sleeper Service (Maple Highway, the Ironhorse)
  sx_ned: { id: 'sx_ned', name: 'Ned Collingwood', car: 'muscle', look: 'nx-sleeper', paint: '#f4f1e6', line: 'Drives a bread van. Nobody asks what is under the floor.', stats: { top: 50.0, accel: 8.4, grip: 1.28 } },
  sx_dee: { id: 'sx_dee', name: 'Dolores “Dee” Mackey', car: 'muscle', look: 'nx-stallion', paint: '#c21f2f', line: 'Fastback, white stripes, and a cassette of one song on repeat.', stats: { top: 50.6, accel: 8.2, grip: 1.3 } },
  sx_rex: { id: 'sx_rex', name: 'Rex Amadi', car: 'muscle', look: 'rv-prism', paint: '#1e1e24', line: 'Restores eighties wedges. Keeps the pop-ups raised to scare people.', stats: { top: 49.4, accel: 8.6, grip: 1.26 } },
  // ---- Yard Queen (boss duel on the Scrapyard Strip)
  sx_marge: { id: 'sx_marge', name: 'Marjorie “Big Marge” Kolbe', car: 'beater', look: 'nx-pickup', paint: '#e8a317', line: 'Owns the other half of the Scrapyard. Rusty Ray pays her rent.', stats: { top: 42.0, accel: 7.0, grip: 1.2 }, boss: true },
  // ---- Stallion Stampede (Ironhorse one-make drag off the harbour wall)
  sx_cody: { id: 'sx_cody', name: 'Cody Lavelle', car: 'muscle', look: 'nx-stallion', paint: '#2f7dd1', line: 'Rodeo rider. Treats the clutch like a gate he has to beat open.', stats: { top: 51.0, accel: 9.2, grip: 1.3 } },
  sx_bea: { id: 'sx_bea', name: 'Bea Thornbury', car: 'muscle', look: 'rv-cordell', paint: '#5b6b3a', line: 'Drives her late husband’s sedan. Fitted the bigger engine herself.', stats: { top: 51.6, accel: 8.9, grip: 1.32 } },
  sx_jonah: { id: 'sx_jonah', name: 'Jonah Steiner', car: 'muscle', paint: '#e6e0d0', line: 'Ironhorse purist. Polishes the chrome before every launch.', stats: { top: 50.4, accel: 9.0, grip: 1.28 } },
  // ---- Brake & Bend (Cliffside Esses, the Altamar)
  sx_philippa: { id: 'sx_philippa', name: 'Philippa Vance', car: 'tourer', look: 'nx-brake', paint: '#2d4a3e', line: 'Shooting brake, two gun dogs in the back, utterly unbothered by hairpins.', stats: { top: 56.0, accel: 9.4, grip: 1.6 } },
  sx_augustin: { id: 'sx_augustin', name: 'Augustin Mercier', car: 'tourer', look: 'rv-regent', paint: '#3a2b2b', line: 'Retired chauffeur. Drives the old saloon like the boss is late.', stats: { top: 56.6, accel: 9.2, grip: 1.58 } },
  sx_rosalind: { id: 'sx_rosalind', name: 'Rosalind Kerr', car: 'tourer', paint: '#b88a2a', line: 'Coast-road photographer. Takes every corner for the light.', stats: { top: 55.4, accel: 9.6, grip: 1.62 } },
  // ---- Rotary Night (Neon Mile, the Kestrel)
  sx_shun: { id: 'sx_shun', name: 'Shun Kurosawa', car: 'tuner', look: 'nx-kaze', paint: '#e03a3a', line: 'Rebuilt the rotary eleven times. It screams like a kettle on the limiter.', stats: { top: 51.2, accel: 9.9, grip: 1.78 } },
  sx_lola: { id: 'sx_lola', name: 'Lola Brandão', car: 'tuner', look: 'rv-tessera', paint: '#ff9f1c', line: 'Drift judge on her nights off. Scores every corner you take, out loud.', stats: { top: 50.6, accel: 10.1, grip: 1.8 } },
  sx_ivo: { id: 'sx_ivo', name: 'Ivo Petrak', car: 'tuner', paint: '#4a4f9a', line: 'Stripped his Kestrel so far it has one seat and no radio.', stats: { top: 51.8, accel: 9.7, grip: 1.76 } },
  // ---- Courier Cup (three rounds downtown: the same three couriers all night)
  sx_fen: { id: 'sx_fen', name: 'Fen Adair', car: 'hothatch', look: 'nx-wagon', paint: '#e2e2da', line: 'Night courier with an estate full of parcels and no patience for one-way streets.', stats: { top: 50.0, accel: 9.8, grip: 1.7 } },
  sx_tamsin: { id: 'sx_tamsin', name: 'Tamsin Oyelaran', car: 'tourer', paint: '#2a3a5c', line: 'Delivers legal papers across town. Has never been served a parking ticket.', stats: { top: 55.0, accel: 9.2, grip: 1.6 } },
  sx_moto: { id: 'sx_moto', name: 'Moto Takeda', car: 'tuner', look: 'nx-kaze', paint: '#18c29c', line: 'Dispatcher by radio, racer by habit. Calls the lights before they change.', stats: { top: 51.0, accel: 10.0, grip: 1.8 } },
  // ---- The Milk Run (boss duel on the Harbor Bridge, the Lumen)
  sx_milkman: { id: 'sx_milkman', name: 'Arthur “The Milkman” Penhallow', car: 'muscle', look: 'nx-sleeper', paint: '#f7f7f2', line: 'Delivers milk at four in the morning at a hundred and ninety. Has never spilled a bottle.', stats: { top: 66.0, accel: 11.2, grip: 1.7 }, boss: true },
  // ---- Gravel Gremlins (Dune Wash, the Corvo)
  sx_tuuli: { id: 'sx_tuuli', name: 'Tuuli Haapala', car: 'rally', look: 'nx-gremlin', paint: '#2e86de', line: 'Learned to drive on a frozen lake. Gravel feels like cheating.', stats: { top: 56.5, accel: 12.3, grip: 2.25 } },
  sx_moss: { id: 'sx_moss', name: 'Moss Abernathy', car: 'rally', look: 'rv-sandpiper', paint: '#d4a017', line: 'Builds buggies out of old fence posts. They mostly hold.', stats: { top: 55.8, accel: 12.6, grip: 2.2 } },
  sx_sal: { id: 'sx_sal', name: 'Salome “Big Sal” Okoye', car: 'rally', look: 'rv-dunerunner', paint: '#7b2d26', line: 'Runs a trophy-truck school. Fails any student who brakes.', stats: { top: 57.2, accel: 12.0, grip: 2.28 } },
  // ---- Dust Devil (boss duel in Red Canyon, after the Canyon Rally)
  sx_saoirse: { id: 'sx_saoirse', name: 'Saoirse “Dust Devil” Quinlan', car: 'rally', look: 'nx-gremlin', paint: '#e8562a', line: 'Never seen without a dust cloud. Some say there is a car inside it.', stats: { top: 60.0, accel: 13.6, grip: 2.45 }, boss: true },
  // ---- Wingman GT3 Cup (Glacier Pass, the Strata)
  sx_rui: { id: 'sx_rui', name: 'Rui Andrade', car: 'gt', look: 'nx-gt3', paint: '#f2c230', line: 'The number 7 car. Talks to his race engineer more than to his family.', stats: { top: 71.0, accel: 12.8, grip: 2.32 } },
  sx_hanne: { id: 'sx_hanne', name: 'Hanne Kjeldsen', car: 'gt', look: 'rv-halden', paint: '#1a6fd1', line: 'Drives the team’s low-drag streamliner. On pole at the Summit three years running.', stats: { top: 71.6, accel: 12.6, grip: 2.35 } },
  sx_kofi: { id: 'sx_kofi', name: 'Kofi Mensah', car: 'gt', look: 'rv-aster', paint: '#2a2d34', line: 'Endurance veteran. Drives the last stint, and every stint before it.', stats: { top: 70.4, accel: 13.0, grip: 2.3 } },
  // ---- Endura Night (Summit Circuit, the Halcyon)
  sx_lucie: { id: 'sx_lucie', name: 'Lucie Fontaine', car: 'proto', look: 'nx-lmp', paint: '#0f4c81', line: 'Team manager who fired her own driver and took the seat.', stats: { top: 80.0, accel: 15.0, grip: 2.55 } },
  sx_tomasz: { id: 'sx_tomasz', name: 'Tomasz Wróbel', car: 'gt', look: 'rv-halden', paint: '#e8e8e8', line: 'Night-stint specialist in a low-drag streamliner. Wears sunglasses at midnight.', stats: { top: 80.6, accel: 14.8, grip: 2.52 } },
  sx_amara: { id: 'sx_amara', name: 'Amara Diallo', car: 'proto', paint: '#6a2c91', line: 'Built her own Halcyon from a crash-damaged chassis.', stats: { top: 79.4, accel: 15.2, grip: 2.58 } },
  // ---- Monaco ’62 Revival (Vireo one-make on the Corniche, a boss in a 1960s racer)
  sx_enzo: { id: 'sx_enzo', name: 'Enzo Calvi', car: 'vireo', paint: '#c62828', line: 'Runs his Vireo in his grandfather’s racing roundels. Says it remembers the road.', stats: { top: 79.0, accel: 15.4, grip: 2.64 } },
  sx_freya: { id: 'sx_freya', name: 'Freya Mørk', car: 'vireo', look: 'rv-corsair', paint: '#cfd8dc', line: 'Targa top off, hairpins on, sunglasses never.', stats: { top: 78.6, accel: 15.6, grip: 2.66 } },
  sx_livia: { id: 'sx_livia', name: 'Contessa Livia Marchetti', car: 'vireo', look: 'nx-monaco', paint: '#1b5e20', line: 'Won the Corniche in 1962. Says the road was harder then.', stats: { top: 80.0, accel: 16.0, grip: 2.72 }, boss: true },
  // ---- Harbour Twins (Port Sprint, the Mako)
  sx_luca: { id: 'sx_luca', name: 'Luca Ferrante', car: 'mako', look: 'rv-varga', paint: '#5d4037', line: 'Twin-turbo shooting brake, and a twin brother in the Mako beside it.', stats: { top: 82.0, accel: 15.9, grip: 2.5 } },
  sx_marco: { id: 'sx_marco', name: 'Marco Ferrante', car: 'mako', paint: '#8d6e63', line: 'The other twin, in the plain Mako. Swears he is the faster one.', stats: { top: 82.4, accel: 15.7, grip: 2.52 } },
  sx_yusuf: { id: 'sx_yusuf', name: 'Yusuf Demir', car: 'meridian', paint: '#00897b', line: 'Harbour pilot by trade. Reads the quay like a tide chart.', stats: { top: 81.6, accel: 16.1, grip: 2.48 } },
  // ---- Airfield Drag (the runway, the Sovereign)
  sx_odette: { id: 'sx_odette', name: 'Odette Laurent', car: 'sovereign', look: 'rv-kade', paint: '#ffd54f', line: 'Bought a Kade Q4 off the harbour shed’s waiting list. Drove it here still in the wrap.', stats: { top: 91.0, accel: 18.0, grip: 2.88 } },
  sx_kasimir: { id: 'sx_kasimir', name: 'Kasimir Nowak', car: 'meridian', paint: '#263238', line: 'Long gears, a long runway, and longer stories about both.', stats: { top: 92.0, accel: 17.2, grip: 2.8 } },
  sx_ingrid: { id: 'sx_ingrid', name: 'Ingrid Halvorsen', car: 'stiletto', paint: '#b71c1c', line: 'Long tail, short temper. Leaves on the green every time.', stats: { top: 91.6, accel: 17.6, grip: 2.84 } },
  // ---- Neon Skyline I · Wedge Night (the Spectre 88's race)
  sx_vince: { id: 'sx_vince', name: 'Vince Moreno', car: 'sovereign', paint: '#c62828', line: 'Collects pop-up headlights. Drives a Sovereign because it has none, and hates that.', stats: { top: 93.0, accel: 19.0, grip: 2.95 } },
  sx_delphine: { id: 'sx_delphine', name: 'Delphine Roux', car: 'stiletto', paint: '#f5f5f5', line: 'Wedge purist. Calls anything with a curve “a pebble”.', stats: { top: 93.6, accel: 18.6, grip: 2.92 } },
  sx_harlan: { id: 'sx_harlan', name: 'Harlan Brooks', car: 'meridian', paint: '#212121', line: 'Was there when the first Spectre won its first race. Wants another look at one.', stats: { top: 94.2, accel: 18.4, grip: 2.9 } },
  // ---- Neon Skyline II · Lightning Run (the Raijin RZ's race)
  sx_aiko: { id: 'sx_aiko', name: 'Aiko Shimizu', car: 'tempest', paint: '#fafafa', line: 'Hybrid engineer. Charges her battery on the downhill and her ego on the straights.', stats: { top: 93.0, accel: 19.4, grip: 3.0 } },
  sx_kenta: { id: 'sx_kenta', name: 'Kenta Ogawa', car: 'proto', look: 'nx-lmp', paint: '#d32f2f', line: 'An endurance prototype on street tyres. Says the street is the endurance.', stats: { top: 93.6, accel: 19.0, grip: 3.02 } },
  sx_mei: { id: 'sx_mei', name: 'Mei Lin Zhao', car: 'mako', look: 'rv-varga', paint: '#ffffff', line: 'Tunes twin-turbos for half the harbour. Keeps the best map for herself.', stats: { top: 92.4, accel: 19.6, grip: 2.98 } },
  // ---- Neon Skyline III · Scissor Doors (the Corsair SV12's race)
  sx_valentina: { id: 'sx_valentina', name: 'Valentina Greco', car: 'sovereign', paint: '#9ccc65', line: 'Opens the doors upward at every fuel stop. Gets applause.', stats: { top: 94.0, accel: 19.4, grip: 3.0 } },
  sx_maxim: { id: 'sx_maxim', name: 'Maxim Orlov', car: 'stiletto', paint: '#151515', line: 'Twelve cylinders or none. Has never owned a car with fewer.', stats: { top: 94.8, accel: 19.0, grip: 2.96 } },
  sx_noemi: { id: 'sx_noemi', name: 'Noemi Basile', car: 'meridian', paint: '#ff6f00', line: 'Revs it to the limiter at red lights. The city has complained in writing.', stats: { top: 95.2, accel: 18.8, grip: 2.94 } },
  // ---- Neon Skyline IV · Silent Running (the Zephyr E-One's race: electric cars only on the grid)
  sx_juno: { id: 'sx_juno', name: 'Juno Castellan', car: 'tempest', look: 'nx-volt', paint: '#e0f7fa', line: 'Crossed the desert on one charge to prove a point. The point was made.', stats: { top: 94.4, accel: 20.0, grip: 3.04 } },
  sx_soren: { id: 'sx_soren', name: 'Søren Brix', car: 'tempest', paint: '#00bcd4', line: 'Silent off the line, silent at the flag. Only his fans make any noise.', stats: { top: 94.0, accel: 20.2, grip: 3.06 } },
  sx_priyanka: { id: 'sx_priyanka', name: 'Priyanka Shah', car: 'sovereign', look: 'rv-kade', paint: '#7c4dff', line: 'Four motors and one rule: the first marker is hers.', stats: { top: 93.6, accel: 20.4, grip: 3.02 } },
  // ---- Neon Skyline V · Midnight Grand Tour (the Nocturne GT's race, a boss)
  sx_celine: { id: 'sx_celine', name: 'Céline Dufour', car: 'meridian', paint: '#1a1a1a', line: 'Drives the expressway with the lights off to see the stars. Turns them on to overtake.', stats: { top: 96.0, accel: 19.2, grip: 3.0 } },
  sx_bastian: { id: 'sx_bastian', name: 'Bastian Kroll', car: 'stiletto', paint: '#3e2723', line: 'Top-speed hunter. Keeps a gauge on his wall from every car he has topped out.', stats: { top: 95.4, accel: 19.6, grip: 3.02 } },
  sx_magnus: { id: 'sx_magnus', name: 'Magnus Thale', car: 'sovereign', paint: '#0b0b0b', line: 'Owns the original Nocturne prototype. Only ever races at midnight; only ever wins.', stats: { top: 96.6, accel: 20.0, grip: 3.06 }, boss: true },
  // ---- Neon Skyline VI · Vortex Trophy (the Vortex RS's race, the chapter's last boss)
  sx_reina: { id: 'sx_reina', name: 'Reina Takagi', car: 'proto', look: 'nx-lmp', paint: '#ff6d00', line: 'Aero engineer. Tapes wool tufts to her wing to watch the air.', stats: { top: 94.0, accel: 20.0, grip: 3.12 } },
  sx_gideon: { id: 'sx_gideon', name: 'Gideon Ashworth', car: 'gt', look: 'nx-gt3', paint: '#37474f', line: 'GT3 champion who wanted a car with more wing. Has found one.', stats: { top: 93.4, accel: 19.8, grip: 3.16 } },
  sx_zofia: { id: 'sx_zofia', name: 'Zofia Kamińska', car: 'tempest', paint: '#ff6a13', line: 'Builds track cars that are legal on no road at all. Brought one anyway.', stats: { top: 95.0, accel: 20.6, grip: 3.2 }, boss: true },
};

// ---------------------------------------------------------------- boss paints

/** The paints the new rival bosses give (any car can wear them once won; registered with the blueprint finishes). */
export const MORE_FINISHES = [
  { name: 'Scrapper Mustard', paint: '#d9a21b' },
  { name: 'Gold Top Cream', paint: '#efe4c4' },
  { name: 'Dust Devil Red', paint: '#b8401f' },
  { name: 'Revival Green', paint: '#1d5a32' },
  { name: 'Midnight Gold', paint: '#b8902f' },
  { name: 'Vortex Orange', paint: '#ff6a13' },
  ...APEX_FINISHES, // 1.29 the Apex Frontier bosses' paints (data/apex.ts)
];

// ---------------------------------------------------------------- events

export const MORE_EVENTS: RaceEvent[] = [
  // ================= early: the Scrapyard and the Suburbs
  {
    id: 'sx-tin-can', name: 'Tin Can Derby', district: 'scrapyard', track: 'scrapyard', rivals: ['sx_kiko', 'sx_bertie', 'sx_nan'],
    payout: pay([100, 70, 50, 40], [16, 11, 8, 6], [1, 1, 0, 0]), firstClear: { cash: 110, crates: 2 },
    requires: { car: 'beater' },
    blurb: 'Three Scrapyard regulars in cars smaller than yours. Bring the Corsa Rojo and launch clean.',
  },
  {
    id: 'sx-haybale', name: 'Haybale Drag', district: 'scrapyard', track: 'scrapyard', rivals: ['sx_clem', 'sx_rosa', 'sx_wally'],
    payout: pay([150, 100, 80, 60], [26, 18, 13, 10], [1, 1, 1, 0]), firstClear: { cash: 140, crates: 3 },
    requires: { beatBoss: 'ray' },
    blurb: 'A pickup, a parcel van and a tow truck on the strip. Work vehicles with work engines: the launch decides it.',
  },
  {
    id: 'sx-school-run', name: 'School Run', district: 'suburbs', track: 'foundry', rivals: ['sx_greta', 'sx_pom', 'sx_devi'],
    payout: pay([210, 150, 110, 85], [36, 25, 18, 14], [2, 1, 1, 0]), firstClear: { cash: 220, crates: 3 },
    requires: { car: 'hothatch' },
    blurb: 'Before the bell, through the Foundry’s two tight bends: a hot estate, a roadster and a driving instructor.',
  },
  {
    id: 'sx-penny-cup', name: 'Penny Cup', district: 'suburbs', track: 'maple', rivals: ['sx_hattie', 'sx_sami', 'sx_otti'],
    payout: pay([190, 140, 100, 75], [30, 21, 16, 12], [2, 1, 1, 0]), firstClear: { cash: 200, crates: 3 },
    requires: { car: 'hothatch' }, partCap: 3, trophy: 'Penny Cup',
    blurb: 'Every part runs as T3 at most, on any car, down Maple Highway. The base car and clean shifts decide it.',
  },
  {
    id: 'sx-sleeper', name: 'Sleeper Service', district: 'suburbs', track: 'maple', rivals: ['sx_ned', 'sx_dee', 'sx_rex'],
    payout: pay([240, 170, 120, 95], [38, 27, 20, 15], [2, 1, 1, 0]), firstClear: { cash: 260, crates: 3 },
    requires: { car: 'muscle' },
    blurb: 'A bread van, a fastback and a wedge with its lamps up, flat out down the highway. Not one of them is as slow as it looks.',
  },
  {
    id: 'sx-yard-queen', name: 'Yard Queen', district: 'scrapyard', track: 'scrapyard', rivals: ['sx_marge'],
    payout: pay([220, 80, 0, 0], [34, 12, 0, 0], [2, 1, 0, 0]), firstClear: { cash: 0, crates: 0 },
    requires: { car: 'hothatch', afterWin: 'sx-haybale' },
    boss: { rival: 'sx_marge', reward: { cash: 350, crates: 4, blueprint: 'Scrapper Mustard', badge: 'Yard Queen' } },
    blurb: 'One on one with Big Marge, who owns the other half of the Scrapyard. Her pickup has an engine from something much bigger.',
  },
  // ================= midgame: the coast, Downtown Nights, the desert
  {
    id: 'sx-coast-trap', name: 'Coast Road Speed Trap', district: 'coastal', track: 'coast', rivals: [],
    payout: pay(flat(80), flat(10), flat(0)), firstClear: { cash: 0, crates: 0 },
    requires: { afterWin: 'coast-crown' }, speedTrap: { bronze: 150, silver: 175, gold: 192 },
    blurb: 'A gate at the far end of the Coast Road, after the sweeper. Scored on your speed through it: tall gears and a late boost.',
  },
  {
    id: 'sx-stampede', name: 'Stallion Stampede', district: 'meets', track: 'harbor', rivals: ['sx_cody', 'sx_bea', 'sx_jonah'], carOnly: 'muscle', trophy: 'Pony Express',
    payout: pay([380, 270, 200, 150], [44, 31, 23, 17], [3, 2, 1, 0]), firstClear: { cash: 500, crates: 3 },
    requires: { car: 'tourer' },
    blurb: 'Ironhorse 455s only, off the harbour wall against a pony car, a sleeper sedan and a purist. A long launch and a short sprint.',
  },
  {
    id: 'sx-brake-bend', name: 'Brake & Bend', district: 'coastal', track: 'cliffs', rivals: ['sx_philippa', 'sx_augustin', 'sx_rosalind'],
    payout: pay([440, 310, 230, 170], [60, 42, 30, 22], [3, 2, 1, 1]), firstClear: { cash: 520, crates: 3 },
    requires: { car: 'tourer' },
    blurb: 'Grand tourers through the cliff esses: a shooting brake, a chauffeur’s saloon and an Altamar. Long cars, tight bends.',
  },
  {
    id: 'sx-rotary-night', name: 'Rotary Night', district: 'downtown', track: 'downtown', rivals: ['sx_shun', 'sx_lola', 'sx_ivo'],
    payout: pay([430, 300, 220, 160], [58, 40, 29, 21], [3, 2, 1, 1]), firstClear: { cash: 500, crates: 3 },
    requires: { car: 'tuner' },
    blurb: 'Four tight corners under the shop signs against a rotary coupé, a drift car and a stripped Kestrel. Grip and short gears.',
  },
  {
    id: 'sx-courier-1', name: 'Courier Cup · Pickup', district: 'downtown', track: 'downtown', rivals: ['sx_fen', 'sx_tamsin', 'sx_moto'],
    series: { id: 'courier', name: 'Courier Cup', round: 1, of: 3 },
    payout: pay([400, 280, 210, 160], [54, 38, 27, 20], [2, 2, 1, 1]), firstClear: { cash: 450, crates: 3 },
    requires: { car: 'tuner' },
    blurb: 'Round 1 of the Courier Cup: three night couriers race their last drop across the Neon Mile.',
  },
  {
    id: 'sx-courier-2', name: 'Courier Cup · Crossing', district: 'downtown', track: 'bridge', rivals: ['sx_tamsin', 'sx_moto', 'sx_fen'],
    series: { id: 'courier', name: 'Courier Cup', round: 2, of: 3 },
    payout: pay([430, 300, 220, 160], [58, 40, 29, 22], [2, 2, 1, 1]), firstClear: { cash: 480, crates: 3 },
    requires: { afterWin: 'sx-courier-1' },
    blurb: 'Round 2: over the harbour bridge, flat out. Top speed and one well-timed boost.',
  },
  {
    id: 'sx-courier-3', name: 'Courier Cup · Last Drop', district: 'downtown', track: 'skyline', rivals: ['sx_moto', 'sx_fen', 'sx_tamsin'],
    series: { id: 'courier', name: 'Courier Cup', round: 3, of: 3 }, trophy: 'Courier Cup',
    payout: pay([470, 330, 240, 180], [62, 44, 31, 23], [3, 2, 1, 1]), firstClear: { cash: 550, crates: 4 },
    requires: { afterWin: 'sx-courier-2' },
    blurb: 'The final round on the Skyline expressway. Win it for the Courier Cup.',
  },
  {
    id: 'sx-milk-run', name: 'The Milk Run', district: 'downtown', track: 'bridge', rivals: ['sx_milkman'],
    payout: pay([800, 280, 0, 0], [90, 30, 0, 0], [4, 1, 0, 0]), firstClear: { cash: 0, crates: 0 },
    requires: { car: 'super' },
    boss: { rival: 'sx_milkman', reward: { cash: 1800, crates: 5, blueprint: 'Gold Top Cream', badge: 'Milk Run' } },
    blurb: 'Four in the morning on the harbour bridge, one on one with the Milkman. His delivery van has a motor it should not have.',
  },
  {
    id: 'sx-gravel-gremlins', name: 'Gravel Gremlins', district: 'desert', track: 'dunes', rivals: ['sx_tuuli', 'sx_moss', 'sx_sal'],
    payout: pay([680, 480, 360, 270], [78, 55, 39, 29], [3, 2, 1, 1]), firstClear: { cash: 900, crates: 4 },
    requires: { car: 'rally' },
    blurb: 'A widebody rally hatch, a fence-post buggy and a trophy truck in the Dune Wash. All-wheel drive and a brave launch.',
  },
  {
    id: 'sx-dust-devil', name: 'Dust Devil', district: 'desert', track: 'canyon', rivals: ['sx_saoirse'],
    payout: pay([850, 300, 0, 0], [95, 32, 0, 0], [4, 1, 0, 0]), firstClear: { cash: 0, crates: 0 },
    requires: { beatBoss: 'sable' },
    boss: { rival: 'sx_saoirse', reward: { cash: 2800, crates: 6, blueprint: 'Dust Devil Red', badge: 'Dust Devil' } },
    blurb: 'Four hairpins, one on one with the Dust Devil. Lorraine Dunn says she is the only driver she ever feared.',
  },
  // ================= late: the Summit and the Azure Riviera
  {
    id: 'sx-wingman-cup', name: 'Wingman GT3 Cup', district: 'summit', track: 'pass', rivals: ['sx_rui', 'sx_hanne', 'sx_kofi'],
    payout: pay([920, 650, 490, 370], [98, 69, 49, 37], [4, 2, 1, 1]), firstClear: { cash: 1250, crates: 4 },
    requires: { car: 'gt' },
    blurb: 'A works GT3 car, a streamliner and an endurance veteran over Glacier Pass. Aero grip through three fast sweepers.',
  },
  {
    id: 'sx-endura-night', name: 'Endura Night', district: 'summit', track: 'summit', rivals: ['sx_lucie', 'sx_tomasz', 'sx_amara'],
    payout: pay([1250, 880, 660, 500], [118, 83, 59, 45], [4, 3, 2, 1]), firstClear: { cash: 1500, crates: 5 },
    requires: { car: 'proto' },
    blurb: 'The full Summit Circuit after dark against a closed-cockpit prototype, a streamliner and a rebuilt Halcyon. Everything counts.',
  },
  {
    id: 'sx-monaco-revival', name: 'Monaco ’62 Revival', district: 'meets', track: 'corniche', rivals: ['sx_enzo', 'sx_freya', 'sx_livia'], carOnly: 'vireo',
    payout: pay([1250, 880, 660, 500], [110, 77, 55, 42], [4, 3, 2, 1]), firstClear: { cash: 0, crates: 0 },
    requires: { car: 'vireo' },
    boss: { rival: 'sx_livia', reward: { cash: 7000, crates: 7, blueprint: 'Revival Green', badge: 'Revival Cup' } },
    blurb: 'Vireo 9Rs only, down the five hairpins against a sixties racer, a targa and a Vireo in old roundels. Contessa Marchetti won here in 1962.',
  },
  {
    id: 'sx-harbour-twins', name: 'Harbour Twins', district: 'riviera', track: 'port', rivals: ['sx_luca', 'sx_marco', 'sx_yusuf'],
    payout: pay([1350, 950, 710, 540], [124, 87, 62, 47], [4, 3, 2, 1]), firstClear: { cash: 1700, crates: 5 },
    requires: { car: 'mako' },
    blurb: 'The Ferrante twins and a harbour pilot in a Meridian off the quay. Twin-turbo shove and three slow corners between the yachts.',
  },
  {
    id: 'sx-boulevard-trap', name: 'Boulevard Speed Trap', district: 'riviera', track: 'grand', rivals: [],
    payout: pay(flat(180), flat(18), flat(0)), firstClear: { cash: 0, crates: 0 },
    requires: { car: 'meridian' }, speedTrap: { bronze: 230, silver: 240, gold: 246 },
    blurb: 'A gate at the end of the Grand Riviera’s last straight. Tall gears, a T10 engine and a boost saved for the end.',
  },
  {
    id: 'sx-esplanade-ta', name: 'Esplanade Time Attack', district: 'trials', track: T('esplanade'), rivals: [],
    payout: pay(flat(160), flat(18), flat(0)), firstClear: { cash: 0, crates: 0 },
    requires: { car: 'ardent' }, timeAttack: { bronze: 20.4, silver: 19.85, gold: 19.6 },
    blurb: 'Solo lap of the Harbour Esplanade: two chicanes and the hairpin. A light car and every exit clean.',
  },
  {
    id: 'sx-airfield-drag', name: 'Airfield Drag', district: 'desert', track: T('airstrip'), rivals: ['sx_odette', 'sx_kasimir', 'sx_ingrid'],
    payout: pay([1750, 1200, 880, 660], [160, 110, 78, 58], [5, 3, 2, 1]), firstClear: { cash: 2100, crates: 5 },
    requires: { car: 'sovereign' }, rivalShift: 'clean',
    blurb: 'A Kade Q4, a Meridian and a Stiletto on the runway. A 250 m standing start decides most of it.',
  },
  // ================= endgame: the Neon Skyline, the Supercar Six (after the Tempest E4)
  {
    id: 'sx-spectre', name: 'Wedge Night', district: 'neon', track: T('overpass'), rivals: ['sx_vince', 'sx_delphine', 'sx_harlan'],
    payout: pay([2400, 1700, 1250, 920], [190, 130, 95, 70], [5, 3, 2, 1]), firstClear: { cash: 3000, crates: 5 },
    requires: { car: 'tempest' }, rivalShift: 'clean',
    blurb: 'Neon Skyline I: the elevated expressway at midnight against three collectors of eighties wedges. Win it for the road to the Spectre 88.',
  },
  {
    id: 'sx-raijin', name: 'Lightning Run', district: 'neon', track: T('docklands'), rivals: ['sx_aiko', 'sx_kenta', 'sx_mei'],
    payout: pay([2600, 1800, 1350, 990], [200, 140, 100, 74], [5, 3, 2, 1]), firstClear: { cash: 3400, crates: 5 },
    requires: { afterWin: 'sx-spectre' }, rivalShift: 'clean',
    blurb: 'Neon Skyline II: four corners between the container stacks against a hybrid, a prototype and a twin-turbo. Win it for the road to the Raijin RZ.',
  },
  {
    id: 'sx-overpass-trap', name: 'Overpass Speed Trap', district: 'neon', track: T('overpass'), rivals: [],
    payout: pay(flat(300), flat(24), flat(1)), firstClear: { cash: 0, crates: 0 },
    requires: { afterWin: 'sx-spectre' }, speedTrap: { bronze: 212, silver: 220, gold: 228 },
    blurb: 'A gate at the end of the Neon Overpass, after the interchange: pure top speed. Gold takes an Uprated car or one of the Supercar Six.',
  },
  {
    id: 'sx-corsair', name: 'Scissor Doors', district: 'neon', track: 'skyline', rivals: ['sx_valentina', 'sx_maxim', 'sx_noemi'],
    payout: pay([2800, 1950, 1450, 1050], [210, 147, 105, 78], [5, 4, 2, 1]), firstClear: { cash: 3800, crates: 6 },
    requires: { afterWin: 'sx-raijin' }, rivalShift: 'clean',
    blurb: 'Neon Skyline III: the Skyline expressway against three twelve-cylinder loudmouths. Win it for the road to the Corsair SV12.',
  },
  {
    id: 'sx-zephyr', name: 'Silent Running', district: 'neon', track: T('docklands'), rivals: ['sx_juno', 'sx_soren', 'sx_priyanka'],
    payout: pay([3000, 2100, 1550, 1150], [220, 154, 110, 82], [5, 4, 2, 1]), firstClear: { cash: 4200, crates: 6 },
    requires: { afterWin: 'sx-corsair' }, rivalShift: 'clean',
    blurb: 'Neon Skyline IV: an all-electric grid in the docklands: a Volt Arrow, a Tempest and a four-motor Kade. Instant torque everywhere; the launch and the exits decide it. Win it for the road to the Zephyr E-One.',
  },
  {
    id: 'sx-nocturne', name: 'Midnight Grand Tour', district: 'neon', track: T('overpass'), rivals: ['sx_celine', 'sx_bastian', 'sx_magnus'],
    payout: pay([3300, 2300, 1700, 1250], [235, 165, 118, 88], [6, 4, 2, 1]), firstClear: { cash: 0, crates: 0 },
    requires: { afterWin: 'sx-zephyr' }, rivalShift: 'clean',
    boss: { rival: 'sx_magnus', reward: { cash: 25000, crates: 8, blueprint: 'Midnight Gold', badge: 'Nocturne' } },
    blurb: 'Neon Skyline V: the overpass at midnight against Magnus Thale, who has only ever won. Beat him for the road to the Nocturne GT.',
  },
  {
    id: 'sx-vortex', name: 'Vortex Trophy', district: 'neon', track: T('docklands'), rivals: ['sx_reina', 'sx_gideon', 'sx_zofia'],
    payout: pay([3600, 2500, 1850, 1350], [250, 175, 125, 93], [6, 4, 2, 1]), firstClear: { cash: 0, crates: 0 },
    requires: { afterWin: 'sx-nocturne' }, rivalShift: 'clean',
    boss: { rival: 'sx_zofia', reward: { cash: 40000, crates: 10, blueprint: 'Vortex Orange', badge: 'Supercar Six' } },
    blurb: 'Neon Skyline VI: the docklands against more wing than the city has ever seen. Beat Zofia Kamińska for the road to the Vortex RS.',
  },
];

/** The six supercar unlock races, in campaign order (CARSYS: each car's `unlock.event`). */
export const SUPERCAR_EVENTS = ['sx-spectre', 'sx-raijin', 'sx-corsair', 'sx-zephyr', 'sx-nocturne', 'sx-vortex'] as const;

/** Where each new event sits in the campaign order of the race list (shown right after this main-route event). */
export const MORE_AFTER: Record<string, string> = {
  'sx-tin-can': 'crusher-run', 'sx-haybale': 'rusty-ray', 'sx-yard-queen': 'foundry-sprint', 'sx-school-run': 'foundry-sprint',
  'sx-penny-cup': 'foundry-sprint', 'sx-sleeper': 'foundry-final', 'sx-coast-trap': 'coast-crown', 'sx-stampede': 'coast-crown',
  'sx-brake-bend': 'coast-crown', 'sx-rotary-night': 'skyline-run', 'sx-courier-1': 'skyline-run', 'sx-courier-2': 'skyline-run',
  'sx-courier-3': 'skyline-run', 'sx-milk-run': 'midnight-run', 'sx-gravel-gremlins': 'dust-stage', 'sx-dust-devil': 'rally-final',
  'sx-wingman-cup': 'glacier-pass', 'sx-endura-night': 'summit-gala', 'sx-monaco-revival': 'corniche', 'sx-harbour-twins': 'port-sprint',
  'sx-boulevard-trap': 'boulevard-run', 'sx-esplanade-ta': 'boulevard-run', 'sx-airfield-drag': 'grand-riviera',
  'sx-spectre': 'launch-final', 'sx-raijin': 'launch-final', 'sx-overpass-trap': 'launch-final', 'sx-corsair': 'launch-final',
  'sx-zephyr': 'launch-final', 'sx-nocturne': 'launch-final', 'sx-vortex': 'launch-final',
  ...APEX_AFTER, // 1.29 the Apex Frontier, after the Neon Skyline
};

/** Rival pace per new event (spread into RIVAL_PACE; measured in tests/more-races.test.ts with PROBE=1). */
export const MORE_PACE: Record<string, number> = {
  'sx-tin-can': 1.141,
  'sx-haybale': 1.124,
  'sx-school-run': 1.230,
  'sx-penny-cup': 1.110,
  'sx-sleeper': 0.994,
  'sx-yard-queen': 1.034,
  'sx-stampede': 1.040,
  'sx-brake-bend': 1.000,
  'sx-rotary-night': 1.037,
  'sx-courier-1': 1.039,
  'sx-courier-2': 0.947,
  'sx-courier-3': 0.981,
  'sx-milk-run': 0.961,
  'sx-gravel-gremlins': 1.010,
  'sx-dust-devil': 0.962,
  'sx-wingman-cup': 1.019,
  'sx-endura-night': 0.987,
  'sx-monaco-revival': 1.095,
  'sx-harbour-twins': 0.908,
  'sx-airfield-drag': 0.923,
  'sx-spectre': 0.965,
  'sx-raijin': 0.927, // (a narrow window on the docklands: re-measure after drivetrain changes)
  'sx-corsair': 0.938,
  'sx-zephyr': 0.954,
  'sx-nocturne': 1.018,
  'sx-vortex': 0.961,
};

/** Every side race (1.29: with the Apex Frontier's, which follow the same side-race rules: never the pick unless an
 *  unlock race, never the away-earnings yardstick). */
export const MORE_IDS: ReadonlySet<string> = new Set([...MORE_EVENTS, ...APEX_EVENTS].map((e) => e.id));
