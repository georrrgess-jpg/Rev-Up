// Development-only presets for late states and fixed seeds. Loaded via ?dev=<preset>&seed=<n>
// only when running `npm run dev`; excluded from production builds by import.meta.env.DEV.
import { expandBoard } from './core/board';
import type { Game } from './core/game';
import { fitRecommended } from './core/install';
import type { GameState, Part } from './core/state';
import { ENABLED_CARS, EVENTS, PRINTER_INTERVAL_S, SIG_DROP, type Family } from './data/tables';
import { SIGS, SIG_IDS, type SigId } from './data/signature';
import { carStages } from './core/progression';
import { MORE_EVENTS } from './data/moreRaces'; // 1.23 ?dev=sxraces
import { MASTERY } from './data/mastery'; // 1.26 ?dev=looks
import { tierReward } from './core/mastery';

function fill(s: GameState, list: [Family, number][]) {
  s.board = s.board.map(() => null);
  s.tray = s.tray.map(() => null);
  list.forEach(([f, t], i) => {
    const p: Part = { id: s.nextPartId++, f, t, q: 'std' };
    if (i < s.board.length) s.board[i] = p;
    else s.tray[i - s.board.length] = p;
  });
}

export function applyPreset(game: Game, preset: string) {
  if (preset === 'partsmix') applyPreset(game, 'shelf'); // builds on the 'shelf' save
  if (preset === 'parts26') applyPreset(game, 't8ironhorse'); // 1.26 Parts Counter: builds on the 't8ironhorse' save
  if (preset === 'sigs') applyPreset(game, 'shelf'); // 1.21 builds on the 'shelf' save
  if (preset === 'beyond') applyPreset(game, 'tempest'); // 1.22 builds on the 'tempest' save
  if (preset === 'sx') applyPreset(game, 'tempest'); // 1.23 builds on the 'tempest' save
  if (preset === 'apex') applyPreset(game, 'sx'); // 1.29 Apex: builds on the 'sx' save
  if (preset === 'apexcars') applyPreset(game, 'sx'); // 1.29 Apex cars: the 'sx' save with the five Apex cars owned and built
  if (preset === 'sxraces') applyPreset(game, 'tempest'); // 1.23 more races: the 'tempest' save with every side race still to win
  if (preset === 'looks') applyPreset(game, 'tempest'); // 1.26 Custom Garage: builds on the 'tempest' save
  if (preset === 'runback') applyPreset(game, 'late'); // 1.26 Run It Back: builds on the 'late' save
  if (preset === 'chapters') applyPreset(game, 'late'); // 1.26 Rival Chapters + Spec Challenge: builds on the 'late' save
  game.transact((s) => {
    switch (preset) {
      // 1.26 Rival Chapters + Spec Challenge (RACEFLOW): the 'late' Ironhorse save with the Scrapyard chapter won, the
      // Suburbs chapter at its finale (race-2 part picked) and the Coast chapter on race 2 (lost twice: the help shows),
      // its intro card still to see; a bronze on this week's Spec Challenge
      case 'chapters': {
        const won = { tries: 2, best: 20, bestGap: 0.25, done: true, claimed: true };
        s.rivalRuns = { 'ch-bolt-1': won, 'ch-bolt-2': won, 'ch-bolt-3': won, 'ch-zoe-1': won, 'ch-zoe-2': won, 'ch-hank-1': won,
          'ch-hank-2': { tries: 2, best: 24.1, bestGap: -0.31, done: false, claimed: false } };
        s.chapters = { picks: { 'ch-bolt': 'tires', 'ch-zoe': 'turbo' }, seen: ['ch-bolt-1', 'ch-bolt-2', 'ch-bolt-3', 'ch-zoe-1', 'ch-zoe-2', 'ch-hank-1'] };
        s.tune = { ...s.tune, beater: 1 };
        s.spec = { 'spec-scamp': { tries: 3, best: 26.61, medal: 1, paid: 1 } };
        s.stats.races = Math.max(s.stats.races, 40);
        break;
      }
      case 'beater-ready':
        s.rep = 44;
        fill(s, [['tires', 2], ['tires', 2], ['engine', 2], ['turbo', 1]]);
        break;
      case 'ray':
        s.owned = ['junker', 'beater']; s.activeCar = 'beater'; s.revealed = [...s.owned];
        s.rep = 80; s.crafted = ['tires:2', 'tires:3']; s.cash = 400; s.nitro = 3;
        s.events['yard-sprint'] = { wins: 2, starts: 2, bestPlace: 1, bestTime: 20 };
        s.events['crusher-run'] = { wins: 1, starts: 2, bestPlace: 1, bestTime: 19.5 };
        fill(s, [['engine', 3], ['tires', 3], ['turbo', 3], ['engine', 1], ['turbo', 2]]);
        break;
      case 'muscle-ready':
        s.owned = ['junker', 'beater', 'hothatch']; s.activeCar = 'hothatch'; s.revealed = [...s.owned];
        s.rep = 990; s.bosses = ['ray']; s.blueprints = ['Ray’s Rust-Red']; s.badges = ['Scrapyard King'];
        s.crafted = ['tires:3', 'turbo:4', 'engine:4']; s.cash = 2000; s.activeS = 1200;
        fill(s, [['engine', 4], ['engine', 4], ['tires', 4], ['turbo', 4]]);
        fitRecommended(s, 'hothatch');
        break;
      case 'late':
        s.owned = ['junker', 'beater', 'hothatch', 'muscle']; s.activeCar = 'muscle'; s.revealed = [...s.owned];
        s.rep = 1400; s.bosses = ['ray']; s.blueprints = ['Ray’s Rust-Red']; s.badges = ['Scrapyard King'];
        s.crafted = ['tires:3', 'turbo:4', 'engine:5']; s.cash = 5000; s.activeS = 1800; s.nitro = 3;
        for (const id of ['yard-sprint', 'crusher-run', 'rusty-ray', 'cul-de-sac', 'maple-mile']) s.events[id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 18 };
        fill(s, [['engine', 5], ['tires', 5], ['turbo', 5], ['engine', 3], ['engine', 3], ['tires', 1], ['turbo', 2]]);
        fitRecommended(s, 'muscle'); // a real save at this point has its build fitted
        break;
      // Endgame states (the Overhaul ladder): parts fitted to the newest car at its cap, Rep just short of the next car.
      case 'desert':
      case 'summit':
      case 'finale': {
        const ladder = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'proto'] as const;
        const upTo = { desert: 'super', summit: 'gt', finale: 'proto' }[preset as 'desert' | 'summit' | 'finale'];
        s.owned = ladder.slice(0, ladder.indexOf(upTo as never) + 1) as never;
        s.activeCar = upTo as never; s.revealed = [...s.owned];
        const cap = { desert: 7, summit: 8, finale: 9 }[preset as 'desert'];
        s.rep = { desert: 5400, summit: 9000, finale: 14200 }[preset as 'desert'];
        s.bosses = ['ray', 'vale', 'nova', ...(preset !== 'desert' ? ['sable'] : [])];
        s.blueprints = ['Ray’s Rust-Red', 'Crown Teal', 'Main Event Neon', ...(preset !== 'desert' ? ['Canyon Ochre'] : [])];
        s.badges = ['Scrapyard King', 'Coastal Crown', 'Main Event Champion', ...(preset !== 'desert' ? ['Canyon Rally Champion'] : [])];
        s.crafted = ['tires:3', 'turbo:4', 'engine:5', 'engine:6', 'tires:6', 'turbo:7', ...(preset !== 'desert' ? ['tires:8', 'engine:8'] : []), ...(preset === 'finale' ? ['turbo:9'] : [])];
        s.cash = 20000; s.activeS = 3600; s.nitro = 3; s.stats.races = 150;
        const later = ['canyon-qualifier', 'mesa-trap', 'dust-stage', 'canyon-stage', 'rally-final', 'ironhorse-revival', 'ta-canyon', 'glacier-pass', 'summit-1000', 'altamar-tour', 'ta-summit', 'summit-gala'];
        const done = { desert: 0, summit: 7, finale: 11 }[preset as 'desert'];
        for (const e of EVENTS) if (!e.heatOf && (!later.includes(e.id) || later.indexOf(e.id) < done)) s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 };
        s.stars = { 'neon-mile': 7, 'skyline-run': 7, 'stock-cup': 7 };
        const fam: Family[] = ['engine', 'tires', 'turbo'];
        s.installed = { [upTo]: Object.fromEntries(fam.map((f) => [f, { id: s.nextPartId++, f, t: cap, q: 'std' }])) };
        fill(s, [['engine', cap - 1], ['tires', cap - 1], ['turbo', cap - 2], ['turbo', cap - 2]]);
        break;
      }
      // Azure Riviera (the supercars): 'riviera' the Summit Gala just won, the Vireo one race of Rep away;
      // 'super1' the Vireo owned and active; 'super2' the Mako too; 'flagship' every car, the Sovereign on T10 parts.
      case 'riviera':
      case 'super1':
      case 'super2':
      case 'flagship': {
        const ladder = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'proto', 'vireo', 'mako', 'sovereign'] as const;
        const upTo = ({ riviera: 'proto', super1: 'vireo', super2: 'mako', flagship: 'sovereign' } as const)[preset as 'riviera'];
        s.owned = ladder.slice(0, ladder.indexOf(upTo) + 1) as never;
        s.activeCar = upTo; s.revealed = [...s.owned];
        s.rep = ({ riviera: 14900, super1: 16500, super2: 20000, flagship: 24000 } as const)[preset as 'riviera'];
        s.bosses = ['ray', 'vale', 'nova', 'sable', 'iver'];
        s.blueprints = ['Ray’s Rust-Red', 'Crown Teal', 'Main Event Neon', 'Canyon Ochre', 'Summit Ice'];
        s.badges = ['Scrapyard King', 'Coastal Crown', 'Main Event Champion', 'Canyon Rally Champion', 'Summit Champion'];
        s.crafted = ['tires:3', 'turbo:4', 'engine:5', 'engine:6', 'tires:6', 'turbo:7', 'tires:8', 'engine:8', 'turbo:9', 'tires:9', 'engine:9', ...(preset === 'flagship' ? ['engine:10'] : [])];
        s.cash = 60000; s.scrap = 4000; s.activeS = 4200; s.nitro = 3; s.stats.races = 220;
        const won = { riviera: [], super1: [], super2: ['corniche'], flagship: ['corniche', 'port-sprint'] }[preset as 'riviera'] as string[];
        for (const e of EVENTS) if (!e.heatOf && (e.district !== 'riviera' && e.id !== 'ta-corniche' && e.id !== 'riviera-night' || won.includes(e.id))) s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 };
        s.stars = { 'neon-mile': 7, 'skyline-run': 7, 'stock-cup': 7 };
        const fam: Family[] = ['engine', 'tires', 'turbo'];
        // the newest car on its best parts (the Sovereign on a T10 engine), the Halcyon on its T9 build
        const fit = (tiers: number[]) => Object.fromEntries(fam.map((f, i) => [f, { id: s.nextPartId++, f, t: tiers[i], q: 'std' as const }]));
        s.installed = { proto: fit([9, 9, 9]), ...(upTo !== 'proto' ? { [upTo]: fit(upTo === 'sovereign' ? [10, 9, 9] : [9, 9, 9]) } : {}) };
        fill(s, [['engine', 9], ['tires', 9], ['turbo', 8], ['turbo', 8], ['engine', 7]]);
        break;
      }
      case 'fullx':
      case 'full': {
        if (preset === 'fullx') expandBoard(s);
        const list: [Family, number][] = [];
        const fams: Family[] = ['engine', 'tires', 'turbo'];
        for (let i = 0; i < s.board.length + s.tray.length; i++) list.push([fams[i % 3], (i % 4) + 1]);
        fill(s, list);
        s.crates.push({ kind: 'std', source: 'printer' }, { kind: 'std', source: 'printer' });
        s.stats.milestones.firstMerge = 1; s.stats.races = 1;
        break;
      }
      case 'cascade':
        fill(s, []);
        s.board[2 * s.cols + 0] = { id: s.nextPartId++, f: 'engine', t: 1, q: 'std' };
        s.board[2 * s.cols + 2] = { id: s.nextPartId++, f: 'engine', t: 1, q: 'std' };
        s.board[1 * s.cols + 2] = { id: s.nextPartId++, f: 'engine', t: 2, q: 'std' };
        s.board[2 * s.cols + 3] = { id: s.nextPartId++, f: 'engine', t: 3, q: 'std' };
        s.board[3 * s.cols + 2] = { id: s.nextPartId++, f: 'engine', t: 4, q: 'std' };
        s.stats.milestones.firstMerge = 1;
        break;
      // ---- 1.9 Circuit presets
      // 'slow': the old slowest stretch — the Strata GTR just won, the Ardent and the Halcyon both open (two goals),
      // Rep part-way, no T8 Turbo yet, cash for one order. 'shelf': a full Parts Shelf (rank 1, 10 parts) and a full
      // bench with over-cap parts. 'ardent' / 'meridian' / 'tempest': each new car owned and active on its build.
      // 1.10 'redline' / 'redline5': the Redline Series open at step 1 (or with steps 1–4 done, the final next) on a
      // Halcyon X save with the Kestrel 1600 (T6), the Corvo (T8), the Ardent (T8) and the Halcyon (T9) built
      case 'redline':
      case 'redline5':
      case 'slow':
      case 'ardent':
      case 'meridian':
      case 'tempest': {
        const series = preset === 'redline' || preset === 'redline5';
        const upTo = ({ slow: 'gt', ardent: 'ardent', meridian: 'meridian', tempest: 'tempest', redline: 'proto', redline5: 'proto' } as const)[preset as 'slow'];
        const all = ENABLED_CARS.map((c) => c.id);
        s.owned = all.slice(0, all.indexOf(upTo) + 1);
        if (preset === 'slow') s.owned = s.owned.filter((c) => c !== 'ardent');
        s.activeCar = upTo; s.revealed = [...s.owned];
        s.rep = ({ slow: 10200, ardent: 11600, meridian: 20400, tempest: 27500, redline: 14000, redline5: 14000 } as const)[preset as 'slow'];
        s.cash = ({ slow: 16000, ardent: 30000, meridian: 60000, tempest: 90000, redline: 40000, redline5: 40000 } as const)[preset as 'slow'];
        s.scrap = 2500; s.activeS = 3600; s.nitro = 3; s.stats.races = 160;
        for (const c of s.owned) { const u = ENABLED_CARS.find((x) => x.id === c)!.unlock; if (u) for (let t = 2; t <= u.tier; t++) if (!s.crafted.includes(`${u.family}:${t}`)) s.crafted.push(`${u.family}:${t}`); }
        for (let k = 0; k < 6; k++) for (const e of EVENTS) {
          if (e.heatOf || s.events[e.id] || (preset !== 'slow' && e.requires.car === upTo)) continue;
          if (e.requires.car && !s.owned.includes(e.requires.car)) continue;
          if (e.requires.afterWin && !s.events[e.requires.afterWin]) continue;
          if (preset === 'tempest' && e.id === 'launch-final') continue;
          if ((preset === 'slow' || series) && (e.id === 'summit-1000' || e.district === 'riviera')) continue;
          s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 };
          if (e.boss) { s.bosses.push(e.boss.rival); s.blueprints.push(e.boss.reward.blueprint); s.badges.push(e.boss.reward.badge); }
        }
        s.stars = { 'neon-mile': 7, 'skyline-run': 7, 'stock-cup': 7 };
        s.stagesPaid = ENABLED_CARS.filter((c) => s.owned.includes(c.id)).flatMap((c) => carStages(c).map((d) => d.key));
        const fam: Family[] = ['engine', 'tires', 'turbo'];
        const cap = ENABLED_CARS.find((c) => c.id === upTo)!.cap;
        s.installed = { [upTo]: Object.fromEntries(fam.map((f) => [f, { id: s.nextPartId++, f, t: cap, q: 'std' as const }])) };
        if (series) {
          for (const [car, t] of [['tuner', 6], ['rally', 8], ['ardent', 8]] as const) s.installed[car] = Object.fromEntries(fam.map((f) => [f, { id: s.nextPartId++, f, t, q: 'std' as const }]));
          s.rivalRuns = {};
          if (preset === 'redline5') for (const id of ['rl-1', 'rl-2', 'rl-3', 'rl-4']) s.rivalRuns[id] = { tries: 2, best: 24, bestGap: 0.3, done: true, claimed: true };
          if (preset === 'redline5') s.blueprints.push('Redline Red');
        }
        s.upgrades = { ...s.upgrades, grid: 1, storage: 1, workshop: 1, printer: 3, crateTier: 3 };
        expandBoard(s);
        fill(s, preset === 'slow' ? [['turbo', 7], ['turbo', 7], ['engine', 7], ['tires', 6], ['turbo', 6]] : [['engine', cap - 1], ['tires', cap - 1], ['turbo', cap - 1], ['engine', 6]]);
        break;
      }
      // 1.23 more races (data/moreRaces.ts): the Tempest save, its finale won, every new side race and rival still to beat,
      // the Tempest on a full T10 build with all three Tune-ups (the Neon Skyline chapter opens with Wedge Night)
      case 'sxraces': {
        s.events['launch-final'] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 };
        if (!s.bosses.includes('vesna')) { s.bosses.push('vesna'); s.blueprints.push('Storm Cyan'); s.badges.push('Launch Control Champion'); }
        for (const e of MORE_EVENTS) {
          delete s.events[e.id];
          if (e.boss) { s.bosses = s.bosses.filter((b) => b !== e.boss!.rival); s.blueprints = s.blueprints.filter((b) => b !== e.boss!.reward.blueprint); s.badges = s.badges.filter((b) => b !== e.boss!.reward.badge); }
          if (e.trophy) s.badges = s.badges.filter((b) => b !== e.trophy);
        }
        s.tune = { ...s.tune, tempest: 3 };
        s.activeCar = 'tempest'; s.pendingReveal = null; s.revealed = [...new Set([...s.revealed, ...s.owned])];
        s.installed.tempest = Object.fromEntries((['engine', 'tires', 'turbo'] as Family[]).map((f) => [f, { id: s.nextPartId++, f, t: 10, q: 'std' as const }]));
        s.cash = 150000;
        break;
      }
      case 'shelf': {
        s.owned = ['junker', 'beater', 'hothatch', 'muscle']; s.activeCar = 'muscle'; s.revealed = [...s.owned];
        s.rep = 1800; s.crafted = ['tires:3', 'turbo:4', 'engine:5']; s.cash = 6000; s.scrap = 300; s.activeS = 1800; s.stats.races = 40;
        s.bosses = ['ray']; s.stats.milestones.firstMerge = 1;
        for (const id of ['yard-sprint', 'crusher-run', 'rusty-ray', 'cul-de-sac', 'maple-mile']) s.events[id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 18 };
        s.upgrades = { ...s.upgrades, storage: 1, workshop: 1 };
        s.shelf = ([['engine', 7], ['tires', 7], ['turbo', 6], ['engine', 6], ['tires', 4], ['turbo', 4], ['engine', 3], ['tires', 3], ['turbo', 2], ['engine', 2]] as [Family, number][])
          .map(([f, t]) => ({ id: s.nextPartId++, f, t, q: 'std' as const }));
        const list: [Family, number][] = [];
        const fams: Family[] = ['engine', 'tires', 'turbo'];
        for (let i = 0; i < s.board.length + s.tray.length; i++) list.push([fams[i % 3], i % 5 === 0 ? 7 : (i % 4) + 1]);
        fill(s, list);
        s.installed = { muscle: Object.fromEntries(fams.map((f) => [f, { id: s.nextPartId++, f, t: 5, q: 'std' as const }])) };
        break;
      }
      // Parts Progression: the fourth car (Ironhorse 455, cap T5) on its T5 build, with merges run ahead — a T8 Engine
      // on the bench and a T8 Tires + T7 Turbo on the Parts Shelf — mid-game Rep and cash, the Altamar GT next.
      case 't8ironhorse': {
        s.owned = ['junker', 'beater', 'hothatch', 'muscle']; s.activeCar = 'muscle'; s.revealed = [...s.owned];
        s.rep = 1950; s.cash = 3500; s.scrap = 220; s.activeS = 1500; s.nitro = 3; s.stats.races = 45;
        s.bosses = ['ray']; s.blueprints = ['Ray’s Rust-Red']; s.badges = ['Scrapyard King'];
        s.crafted = ['tires:2', 'tires:3', 'tires:4', 'tires:5', 'tires:6', 'tires:7', 'turbo:2', 'turbo:3', 'turbo:4', 'turbo:5', 'turbo:6', 'engine:2', 'engine:3', 'engine:4', 'engine:5', 'engine:6', 'engine:7', 'engine:8'];
        s.stats.milestones.firstMerge = 1;
        for (const id of ['yard-sprint', 'crusher-run', 'rusty-ray', 'cul-de-sac', 'maple-mile', 'foundry-sprint', 'tapeback-trophy', 'foundry-final', 'harbor-launch']) s.events[id] = { wins: 1, starts: 2, bestPlace: 1, bestTime: 18 };
        s.stagesPaid = ENABLED_CARS.filter((c) => s.owned.includes(c.id)).flatMap((c) => carStages(c).map((d) => d.key));
        s.upgrades = { ...s.upgrades, storage: 1, printer: 2, crateTier: 2 };
        fill(s, [['engine', 8], ['turbo', 6], ['turbo', 6], ['engine', 4], ['tires', 3], ['turbo', 2], ['engine', 1]]); // a T6 Turbo pair: one merge to a T7 (Overbuilt +2)
        s.shelf = ([['tires', 8], ['turbo', 7]] as [Family, number][]).map(([f, t]) => ({ id: s.nextPartId++, f, t, q: 'std' as const }));
        s.installed = { muscle: Object.fromEntries((['engine', 'tires', 'turbo'] as Family[]).map((f) => [f, { id: s.nextPartId++, f, t: 5, q: 'std' as const }])) };
        break;
      }
      // 1.20 Parts & Polish: the 'shelf' save with a mixed board — every family, tiers T1–T10, standard, Polished and
      // Mint side by side, parts above the car's cap and matching pairs — and mixed qualities in Parts Storage.
      case 'partsmix': {
        const fams: Family[] = ['engine', 'tires', 'turbo'];
        const qs = ['std', 'polished', 'mint'] as const;
        const n = s.board.length + s.tray.length;
        s.board = s.board.map(() => null); s.tray = s.tray.map(() => null);
        for (let i = 0; i < n; i++) {
          const p: Part = { id: s.nextPartId++, f: fams[i % 3], t: (Math.floor(i / 3) % 10) + 1, q: qs[(i + Math.floor(i / 9)) % 3] };
          if (i < s.board.length) s.board[i] = p; else s.tray[i - s.board.length] = p;
        }
        s.shelf = (s.shelf ?? []).map((p, i) => p && { ...p, q: qs[i % 3] });
        s.installed = { muscle: { engine: { id: s.nextPartId++, f: 'engine', t: 5, q: 'mint' }, tires: { id: s.nextPartId++, f: 'tires', t: 5, q: 'polished' }, turbo: { id: s.nextPartId++, f: 'turbo', t: 4, q: 'std' } } };
        break;
      }
      // 1.21 Signature parts: all fifteen on the board at mixed tiers and qualities (a same-signature pair, a plain part
      // that feeds one, two different signatures of one tier side by side), more in the rack and Parts Storage, three
      // fitted to the Corvo Rally (cap T8), and the collection complete.
      // 1.26 Parts Counter: a midgame save with T8 parts its cars can't run in full — the Altamar GT (cap T6) just bought,
      // on a T5 Engine / T4 Turbo / T4 Tires build; Storage holds a T8 Engine, a T8 Tires and a T7 Turbo (kept for later
      // cars), a T6 Engine that fits, and low-tier parts; a T8 Engine on the bench too. The counter sells up to T5 here
      // (T6 is the next car's keystone tier, merged), so a swap gives T5: "T8 Engine → T5 Turbo for the Altamar GT".
      // 40 scrap and $900: a T5 catalog part (64 scrap / $1,200 list) is a race or two away, so a pin has a purpose.
      case 'parts26': {
        s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer']; s.activeCar = 'tourer'; s.revealed = [...s.owned];
        s.rep = 2600; s.cash = 900; s.scrap = 40;
        s.events['coast-crown'] = { wins: 1, starts: 2, bestPlace: 1, bestTime: 24 };
        s.stagesPaid = ENABLED_CARS.filter((c) => s.owned.includes(c.id)).flatMap((c) => carStages(c).map((d) => d.key));
        s.upgrades = { ...s.upgrades, storage: 2 };
        s.shelf = ([['engine', 8], ['tires', 8], ['turbo', 7], ['engine', 6], ['tires', 5], ['turbo', 3], ['engine', 2], ['tires', 2]] as [Family, number][])
          .map(([f, t]) => ({ id: s.nextPartId++, f, t, q: 'std' as const }));
        const mk = (f: Family, t: number): Part => ({ id: s.nextPartId++, f, t, q: 'std' });
        const all = (t: number) => ({ engine: mk('engine', t), turbo: mk('turbo', t), tires: mk('tires', t) });
        s.installed = { ...s.installed, junker: all(2), beater: all(3), hothatch: all(4), tourer: { engine: mk('engine', 5), turbo: mk('turbo', 4), tires: mk('tires', 4) } };
        s.favorites = [];
        s.partPin = null;
        break;
      }
      case 'sigs': {
        s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally']; s.activeCar = 'rally'; s.revealed = [...s.owned];
        s.crafted = [...new Set([...s.crafted, 'engine:6', 'tires:6', 'turbo:7', 'tires:8', 'engine:8'])];
        s.stagesPaid = ENABLED_CARS.filter((c) => s.owned.includes(c.id)).flatMap((c) => carStages(c).map((d) => d.key));
        const qs = ['std', 'polished', 'mint'] as const;
        const sig = (x: SigId, t: number, q: Part['q'] = 'std'): Part => ({ id: s.nextPartId++, f: SIGS[x].f, t, q, x });
        const plain = (f: Family, t: number, q: Part['q'] = 'std'): Part => ({ id: s.nextPartId++, f, t, q });
        s.board = s.board.map(() => null); s.tray = s.tray.map(() => null);
        const list: Part[] = SIG_IDS.map((x, i) => sig(x, Math.max(SIGS[x].entry, 3 + (i % 5)), qs[i % 3]));
        list.push(sig('kiln6', 4, 'polished'), plain('engine', 4), sig('vesper13', 5), sig('bastion8', 5), plain('tires', 5), plain('turbo', 3), plain('engine', 6, 'mint'));
        list.forEach((p, i) => { if (i < s.board.length) s.board[i] = p; });
        s.tray[0] = sig('graphite', 3); s.tray[1] = sig('hornet', 3, 'polished');
        s.shelf = [sig('silica', 6, 'mint'), sig('nova', 8), ...(s.shelf ?? []).slice(0, 4)];
        s.installed = { ...s.installed, rally: { engine: sig('bastion8', 8, 'polished'), tires: sig('mistral', 8), turbo: sig('lumina', 8, 'mint') } };
        s.sig = { found: [...SIG_IDS], pity: 0, rng: 7 };
        break;
      }
      // 1.22 Beyond Ten: every car to the Tempest owned and the main game won, the Tempest Uprated to T13 and the
      // Sovereign to T11, the Beyond I–III events won; T11–T15 parts of every family and quality (some signature parts)
      // on the board, the rack, Parts Storage and fitted; cash and scrap for the next Uprate on the Sovereign.
      case 'beyond': {
        if (!s.owned.includes('tempest')) s.owned.push('tempest');
        s.revealed = [...s.owned]; s.activeCar = 'tempest';
        for (const e of EVENTS) {
          if (e.heatOf || e.roundOf || s.events[e.id] || e.requires.cap) continue;
          s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 } as never;
          if (e.boss && !s.bosses.includes(e.boss.rival)) { s.bosses.push(e.boss.rival); s.blueprints.push(e.boss.reward.blueprint); s.badges.push(e.boss.reward.badge); }
        }
        for (const id of ['beyond-1', 'beyond-2', 'beyond-3']) s.events[id] = { wins: 2, starts: 3, bestPlace: 1, bestTime: 24 } as never;
        s.uprate = { tempest: 3, sovereign: 1 };
        s.tune = { ...s.tune, tempest: 3, sovereign: 3 };
        s.rep = 92000; s.cash = 640000; s.scrap = 9000; s.nitro = 4;
        s.upgrades = { ...s.upgrades, grid: 3, storage: 4, workshop: 4, printer: 4, crateTier: 4, nitroTank: 2, crew: 1, lockup: 1 };
        s.crafted = [...new Set([...s.crafted, ...(['engine', 'tires', 'turbo'] as Family[]).flatMap((f) => [10, 11, 12, 13, 14, 15].map((t) => `${f}:${t}`))])];
        const qs = ['std', 'polished', 'mint'] as const;
        const plain = (f: Family, t: number, q: Part['q'] = 'std'): Part => ({ id: s.nextPartId++, f, t, q });
        const sig = (x: SigId, t: number, q: Part['q'] = 'std'): Part => ({ id: s.nextPartId++, f: SIGS[x].f, t, q, x });
        const fams: Family[] = ['engine', 'tires', 'turbo'];
        s.board = s.board.map(() => null); s.tray = s.tray.map(() => null);
        const list: Part[] = [];
        for (let t = 11; t <= 15; t++) for (const f of fams) list.push(plain(f, t, qs[(t + fams.indexOf(f)) % 3]));
        list.push(plain('engine', 12), plain('engine', 12), plain('tires', 11, 'polished'), plain('turbo', 10), plain('turbo', 10, 'mint'));
        list.push(sig('aurora12', 12, 'polished'), sig('nova', 14), sig('lumina', 11, 'mint'), sig('halo6', 13));
        list.forEach((p, i) => { if (i < s.board.length) s.board[i] = p; });
        s.tray[0] = plain('engine', 9); s.tray[1] = sig('cyclone', 15, 'polished');
        s.shelf = [plain('tires', 13, 'mint'), plain('turbo', 12, 'polished'), sig('silica', 11), plain('engine', 15)];
        s.installed = {
          tempest: { engine: sig('aurora12', 13, 'mint'), tires: plain('tires', 13, 'polished'), turbo: plain('turbo', 12) },
          sovereign: { engine: plain('engine', 11), tires: plain('tires', 11), turbo: sig('gemini', 11, 'polished') },
          proto: { engine: plain('engine', 9), tires: plain('tires', 9), turbo: plain('turbo', 9) },
        };
        s.sig = { found: [...SIG_IDS], pity: 0, rng: 7 };
        s.crates = [];
        break;
      }
      // 1.23 Supercar Six: the 'tempest' save with the main game won, every car (all six new supercars) owned and revealed (each on a
      // full factory build at its cap, three Tune-ups on the Vortex), their unlock races won, the Spectre 88 active
      case 'sx': {
        const six = ['spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex'] as const;
        for (const e of EVENTS) {
          if (e.heatOf || e.roundOf || s.events[e.id] || e.requires.cap) continue;
          s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 } as never;
          if (e.boss && !s.bosses.includes(e.boss.rival)) { s.bosses.push(e.boss.rival); s.blueprints.push(e.boss.reward.blueprint); s.badges.push(e.boss.reward.badge); }
        }
        // every enabled car owned (the side cars too, so no older reveal queues up on load)
        for (const c of ENABLED_CARS) if (!s.owned.includes(c.id)) s.owned.push(c.id);
        s.revealed = [...s.owned]; s.activeCar = 'spectre'; s.pendingReveal = null;
        s.rep = 60000; s.cash = 400000; s.scrap = 6000; s.nitro = 4;
        const fams: Family[] = ['engine', 'tires', 'turbo'];
        for (const id of six) {
          const c = ENABLED_CARS.find((x) => x.id === id)!;
          s.installed[id] = Object.fromEntries(fams.map((f) => [f, { id: s.nextPartId++, f, t: c.cap, q: 'std' as const }]));
          for (let t = 2; t <= c.cap; t++) for (const f of fams) if (!s.crafted.includes(`${f}:${t}`)) s.crafted.push(`${f}:${t}`);
        }
        s.tune = { ...s.tune, vortex: 3 };
        s.stagesPaid = [...new Set([...(s.stagesPaid ?? []), ...ENABLED_CARS.filter((c) => s.owned.includes(c.id)).flatMap((c) => carStages(c).map((d) => d.key))])];
        break;
      }
      // 1.26 Custom Garage: the 'tempest' save with a few colours, rims, a livery and wings owned; the Tempest at Silver
      // mastery (Bronze and Silver pieces earned, Gold up still to earn) wearing Look A, and a second look ("Night Run")
      // saved with a different paint, rims, accent and wing
      case 'looks': {
        s.pendingReveal = null; s.revealed = [...s.owned]; s.cash = 12000; s.activeCar = 'tempest';
        for (const id of ['paint:signal', 'paint:midnight', 'paint:safety', 'wheel:fivespoke', 'wheel:dish', 'livery:stripes', 'material:metallic:tempest', 'kit:spoiler:gt', 'kit:spoiler:ducktail', 'kit:skirts:street'])
          if (!(s.owns ??= []).includes(id)) s.owns.push(id);
        const mp = MASTERY.tempest!;
        const tiers = ['bronze', 'silver'] as const;
        s.masteryPath = { cars: { ...(s.masteryPath?.cars ?? {}), tempest: { p: {}, done: mp.steps.filter((st) => (tiers as readonly string[]).includes(st.tier)).map((st) => st.id), tiers: [...tiers] } } };
        for (const t of tiers) for (const it of tierReward('tempest', t).items) if (!s.owns.includes(it.id)) s.owns.push(it.id);
        s.paints.tempest = '#c8231f';
        s.style.tempest = { wheel: 'fivespoke', livery: 'stripes', kit: { spoiler: 'gt', badge: 'm-tempest' } };
        s.looks = { tempest: { active: 0, names: ['Street', 'Night Run'], saved: [null, { paint: '#1b2b57', style: { wheel: 'dish', material: 'metallic', accent: '#36f0d0', kit: { spoiler: 'ducktail', skirts: 'street' } } }] } };
        break;
      }
      // 1.21 the first signature drop: the Corsa Rojo owned, the pity counter one short, a printer crate seconds away
      case 'sigfirst': {
        s.owned = ['junker', 'beater']; s.activeCar = 'beater'; s.revealed = [...s.owned];
        s.rep = 120; s.crafted = ['tires:2', 'tires:3']; s.cash = 400; s.stats.milestones.firstMerge = 1; s.stats.races = 8; s.activeS = 600;
        s.tips = { ...s.tips, nitro: true };
        fill(s, [['engine', 3], ['tires', 3], ['turbo', 2], ['engine', 1], ['turbo', 1]]);
        s.crates = [];
        s.printerS = PRINTER_INTERVAL_S[0] - 3;
        s.sig = { found: [], pity: SIG_DROP.pity - 1, rng: 7 };
        break;
      }
      // 1.26 Run It Back: a midgame player past the first races, every Suburbs sprint open (race one, lose it, read the
      // observation, open the timing slip, rematch with the same rivals)
      // 1.29 Apex: the 'sx' save (the Neon Skyline won, every older car owned) with the Apex cars not yet won, a strong
      // Uprated garage (the Vortex RS at T14, the Tempest and the Nocturne GT at T13, the Zephyr E-One at T12, each on a
      // full build at its cap) and every Apex Frontier race still to win: the frontier opens with Crest Line
      // 1.29 Apex cars (CARS): the 'sx' save (every enabled car owned) with the five Apex cars built to T10 and the
      // Zenith out; &reveal=<id> queues that car's reveal
      case 'apexcars': {
        const fams: Family[] = ['engine', 'tires', 'turbo'];
        for (const id of ['zenith', 'obsidian', 'aurora', 'tachyon', 'helion'] as const) s.installed[id] = Object.fromEntries(fams.map((f) => [f, { id: s.nextPartId++, f, t: 10, q: 'std' as const }]));
        s.activeCar = 'zenith';
        const rv = new URLSearchParams(location.search).get('reveal');
        if (rv && s.owned.includes(rv as never)) s.pendingReveal = rv as never;
        break;
      }
      case 'apex': {
        const apexCars = ['zenith', 'obsidian', 'aurora', 'tachyon', 'helion'];
        s.owned = s.owned.filter((c) => !apexCars.includes(c)); s.revealed = s.revealed.filter((c) => !apexCars.includes(c)); s.pendingReveal = null;
        for (const id of Object.keys(s.events)) if (id.startsWith('ax-')) delete s.events[id];
        s.uprate = { ...(s.uprate ?? {}), vortex: 4, tempest: 3, nocturne: 3, zephyr: 2 };
        const fams: Family[] = ['engine', 'tires', 'turbo'];
        for (const [car, t] of [['vortex', 14], ['tempest', 13], ['nocturne', 13], ['zephyr', 12]] as const) s.installed[car] = Object.fromEntries(fams.map((f) => [f, { id: s.nextPartId++, f, t, q: 'mint' as const }]));
        s.crafted = [...new Set([...s.crafted, ...fams.flatMap((f) => [10, 11, 12, 13, 14].map((t) => `${f}:${t}`))])];
        s.tune = { ...s.tune, vortex: 3, tempest: 3, nocturne: 3 };
        s.activeCar = 'vortex'; s.rep = 62000; s.cash = 500000; s.scrap = 8000;
        break;
      }
      case 'runback': {
        s.stats.races = Math.max(s.stats.races, 24); s.stats.milestones.firstMerge ??= 1; s.tips = { ...s.tips, nitro: true };
        s.splitBest = {};
        break;
      }
      case 'offline':
        s.offline.lastSeenAt = Date.now() - 3 * 3600 * 1000; // three hours away, priced by the real rule on load
        break;
      case 'reveal':
        s.owned = ['junker', 'beater']; s.activeCar = 'beater'; s.pendingReveal = 'beater'; s.crafted = ['tires:3']; s.rep = 50;
        break;
    }
    return [];
  });
}
