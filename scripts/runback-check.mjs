// 1.26 Run It Back in headless Chromium at 390×844 and 320×568: a player who loses sees one specific change under the
// headline (from the run's own telemetry), opens the timing slip in one tap (launch, shifts with ms, nitro, splits,
// Test & Compare), and reaches a same-conditions rematch (same seed: same rivals, same start) in one tap. A clean win
// keeps the ordinary Rematch. No clipped text, buttons ≥ 40 px. Screenshots go to OUT.
// Usage: npx vite --port 5263 (dev build: ?dev presets) then  node scripts/runback-check.mjs [port] [outDir]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '5263';
const OUT = process.argv[3] || '.runback-shots';
mkdirSync(OUT, { recursive: true });
const results = [];
const ok = (name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

async function open(browser, w, hh) {
  const ctx = await browser.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(`http://localhost:${port}/?dev=runback&seed=3`);
  await page.waitForSelector('.nav');
  await page.evaluate(() => window.revup.game.transact((d) => { Object.assign(d.tips, { skipGuide: true, quickRace: true, jobs: true, storage: true, fitDone: true }); return []; }));
  await page.waitForTimeout(700);
  await page.evaluate(() => { const { game, app } = window.revup; const c = game.state.pendingReveal; if (c) game.transact((d) => { d.pendingReveal = null; if (!d.revealed.includes(c)) d.revealed.push(c); return []; });
    if (app.reveal) { app.reveal.el.remove(); app.reveal = null; app.busy = false; } });
  return { ctx, page };
}

async function clipped(page, root) {
  return page.evaluate((root) => {
    const r = document.querySelector(root); if (!r) return ['(no root)'];
    const W = innerWidth; const bad = [];
    for (const el of r.querySelectorAll('button, .gap-main, .gap-sub, .res-obs, .place, small, summary, .rb-sec, .rb-sh, td, th, span')) {
      const b = el.getBoundingClientRect(); if (!b.width || !b.height) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden') continue;
      if (b.left < -1 || b.right > W + 1) bad.push(`${el.className || el.tagName} off-screen ${Math.round(b.left)}..${Math.round(b.right)}`);
      if (el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis' && cs.overflow !== 'visible') bad.push(`${el.className || el.tagName} overflows ${el.scrollWidth}>${el.clientWidth}: ${el.textContent.slice(0, 30)}`);
      if (el.tagName === 'BUTTON' && b.height < 40 && !el.closest('.race-more')) bad.push(`${el.className} button ${Math.round(b.height)}px tall`);
    }
    return bad;
  }, root);
}

async function finishRace(page, { late = true, nitro = false } = {}) {
  await page.waitForFunction(() => window.__race && window.__race.countdown <= 0, null, { timeout: 15000 });
  return page.evaluate(({ late, nitro }) => {
    const r = window.__race; const sim = r.sim; let n = 0; let wait = -1;
    while (sim.player.finishTime === null && !sim.done && n++ < 20000) {
      const cue = sim.shiftCue();
      // late on every shift: tap 8 frames after the cue goes late (a clear, fixable mistake)
      if (late) { if (cue === 'late' && wait < 0) wait = 20; if (wait >= 0 && wait-- === 0) { sim.tapShift(); wait = -1; } }
      else if (cue === 'green') sim.tapShift();
      if (nitro && sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
      sim.step();
    }
    return { seed: r.setup.seed, raceId: r.raceId, event: r.setup.eventId };
  }, { late, nitro });
}

(async () => {
  const browser = await chromium.launch();
  for (const [w, hh] of [[390, 844], [320, 568]]) {
    const tag = `${w}x${hh}`;
    const { ctx, page } = await open(browser, w, hh);
    // start a named event the save has won before, then drive it badly
    await page.evaluate(([EV, process_car]) => { const { app, game } = window.revup; game.setActiveCar(process_car); app.go('race'); app.views.race.startLive(EV); }, [process.env.EV || 'foundry-final', process.env.CAR || 'hothatch']);
    const first = await finishRace(page);
    await page.waitForSelector('.result .card', { timeout: 30000 });
    await page.waitForTimeout(500);
    const place = await page.evaluate(() => window.revup.game.state.lastResult?.place);
    const obs = await page.evaluate(() => document.querySelector('.result .res-obs')?.textContent ?? null);
    ok(`${tag} lost the race`, place > 1, `place ${place}`);
    ok(`${tag} one observation under the headline names a change`, !!obs && /shift was \d+ ms late|nitro|unused/.test(obs), obs ?? '(none)');
    const head = await page.evaluate(() => document.querySelector('.result .gap-main')?.textContent);
    console.log('   headline:', head);
    const rem = await page.evaluate(() => { const b = document.querySelector('.result .res-rematch'); const r = b?.getBoundingClientRect(); return b ? { text: b.textContent, primary: b.classList.contains('primary'), inView: r.bottom <= innerHeight && r.top >= 0, h: r.height } : null; });
    ok(`${tag} Rematch says same rivals and is in reach without scrolling`, !!rem && /Same rivals/.test(rem.text) && rem.inView, JSON.stringify(rem));
    await page.screenshot({ path: `${OUT}/result-${tag}.png` });
    // the timing slip: one tap
    await page.click('.result .rb-slip > summary');
    await page.waitForTimeout(200);
    const slip = await page.evaluate(() => { const d = document.querySelector('.result .rb-slip'); return d ? { open: d.open, shifts: d.querySelectorAll('.rb-sh').length, late: d.querySelectorAll('.rb-sh.late, .rb-sh.missed').length, splits: d.querySelectorAll('.rb-splits tbody tr').length, test: !!d.querySelector('.rb-links .btn'), text: d.textContent.slice(0, 400) } : null; });
    ok(`${tag} timing slip opens: launch, shifts with ms, nitro, splits, Test & Compare link`, !!slip && slip.open && slip.shifts > 2 && slip.late > 0 && slip.splits > 2 && slip.test && /0–60/.test(slip.text), JSON.stringify({ ...slip, text: undefined }));
    await page.evaluate(() => document.querySelector('.result .rb-slip').scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${OUT}/slip-${tag}.png` });
    const bad = await clipped(page, '.result');
    ok(`${tag} result card: no clipped text, no off-screen boxes, buttons ≥ 40 px`, bad.length === 0, bad.slice(0, 6).join(' | '));
    // one tap: Rematch → same seed, a new race
    await page.click('.result .res-rematch');
    await page.waitForFunction((id) => window.__race && window.__race.raceId !== id, first.raceId, { timeout: 10000 });
    const again = await page.evaluate(() => ({ seed: window.__race.setup.seed, raceId: window.__race.raceId, event: window.__race.setup.eventId, rivals: window.__race.sim.racers.map((r) => `${r.id}:${r.stats.top.toFixed(3)}`).join(',') }));
    ok(`${tag} one-tap rematch: same event, same seed, new race`, again.seed === first.seed && again.event === first.event && again.raceId !== first.raceId, JSON.stringify({ first, again }));
    // win it clean: the result offers the ordinary Rematch (new seed)
    await finishRace(page, { late: false, nitro: true });
    await page.waitForSelector('.result .card', { timeout: 30000 });
    await page.waitForTimeout(500);
    const won = await page.evaluate(() => ({ place: window.revup.game.state.lastResult?.place, close: /Won by 0\.[0-2]/.test(document.querySelector('.result .gap-main')?.textContent ?? ''), same: !!document.querySelector('.result .res-rematch .rb-same'), obs: document.querySelector('.result .res-obs')?.textContent ?? null }));
    console.log('   second run:', JSON.stringify(won));
    if (won.place === 1 && !won.close) ok(`${tag} a clear win keeps the ordinary Rematch`, !won.same, JSON.stringify(won));
    await page.screenshot({ path: `${OUT}/result2-${tag}.png` });
    await ctx.close();
  }
  await browser.close();
  const fails = results.filter((x) => !x).length;
  console.log(`${results.length - fails}/${results.length} passed`);
  process.exit(fails ? 1 : 0);
})();
