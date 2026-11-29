// 1.17 Race menu and result checks in headless Chromium at 390×844 and 320×568 (the smallest supported width): Quick
// Race starts in one tap from opening the menu and its label carries through the start, the HUD and the result; named
// events keep their name; Most Cash / Most Rep follow the numbers shown; Back to events keeps the sort, the scroll and
// the open card; Rematch keeps the mode; one primary per screen; no clipped text or buttons. Screenshots go to OUT.
// Usage: npx vite --port 5192 (dev build: ?dev presets) then  node scripts/race-menu-check.mjs [tag] [port] [outDir]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const tag = process.argv[2] || 'check';
const port = process.argv[3] || '5192';
const OUT = process.argv[4] || '.race-menu-shots';
mkdirSync(OUT, { recursive: true });
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

async function open(browser, w, hh, preset) {
  const ctx = await browser.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(`http://localhost:${port}/?dev=${preset}&seed=3`);
  await page.waitForSelector('.nav');
  await page.evaluate(() => window.revup.game.transact((d) => { Object.assign(d.tips, { skipGuide: true, quickRace: true, jobs: true, storage: true, fitDone: true }); return []; }));
  await page.waitForTimeout(700);
  // (a car reveal another workstream's preset may queue: skip it, it is not what this check is about)
  await page.evaluate(() => { const { game, app } = window.revup; const c = game.state.pendingReveal; if (c) game.transact((d) => { d.pendingReveal = null; if (!d.revealed.includes(c)) d.revealed.push(c); return []; });
    if (app.reveal) { app.reveal.el.remove(); app.reveal = null; app.busy = false; } });
  return { ctx, page };
}

/** Clipped text / buttons inside a root: overflowing boxes or boxes past the viewport's sides. */
async function clipped(page, root) {
  return page.evaluate((root) => {
    const r = document.querySelector(root);
    if (!r) return ['(no root)'];
    const W = innerWidth;
    const bad = [];
    for (const el of r.querySelectorAll('button, .name, .rm-qname, .rm-qsub, .rm-type, .rm-pay, .gap-main, .gap-sub, .res-kicker, .place, h2, small, .hud-mode, .rm-goal b')) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      if (el.closest('[hidden], .comp-strip, .race-jump')) continue; // (horizontal scrollers by design)
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden') continue;
      if (b.left < -1 || b.right > W + 1) bad.push(`${el.className || el.tagName} off-screen ${Math.round(b.left)}..${Math.round(b.right)}`);
      // text that overflows its own box (ellipsis on purpose excepted)
      if (el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis' && cs.overflow !== 'visible') bad.push(`${el.className || el.tagName} overflows ${el.scrollWidth}>${el.clientWidth}: ${el.textContent.slice(0, 30)}`);
      // text sticking out of its button (a label wider than the button it sits in)
      const btn = el.tagName !== 'BUTTON' && el.closest('button');
      if (btn) { const bb = btn.getBoundingClientRect(); if (b.left < bb.left - 1 || b.right > bb.right + 1) bad.push(`${el.className || el.tagName} sticks out of its button: ${el.textContent.slice(0, 30)}`); }
    }
    return bad;
  }, root);
}

/** Primary buttons visible on screen inside a root. */
async function primaries(page, root) {
  return page.evaluate((root) => Array.from(document.querySelectorAll(`${root} .btn.primary`)).filter((b) => { const r = b.getBoundingClientRect(); return r.width && r.height && !b.closest('[hidden]'); }).map((b) => b.textContent.trim().slice(0, 30)), root);
}

/** Drive the live race to the finish: shift on green, except one late shift into `lateGear` (0-based target gear). */
async function finishRace(page, { lateInto = 3, nitro = true } = {}) {
  await page.waitForFunction(() => window.__race && window.__race.countdown <= 0, null, { timeout: 15000 });
  await page.evaluate(({ lateInto, nitro }) => {
    const r = window.__race; const sim = r.sim;
    let n = 0;
    while (sim.player.finishTime === null && !sim.done && n++ < 20000) {
      const cue = sim.shiftCue();
      const into = sim.player.gear + 1;
      if (cue === 'green' && into !== lateInto && lateInto >= 0) sim.tapShift();
      if (cue === 'late' && into === lateInto) sim.tapShift();
      if (nitro && sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
      sim.step();
    }
  }, { lateInto, nitro });
  await page.waitForSelector('.result .card', { timeout: 15000 });
  await page.waitForTimeout(400);
}

(async () => {
  const browser = await chromium.launch();
  for (const [w, hh] of [[390, 844], [320, 568]]) {
    for (const preset of ['late', 'desert']) {
      const { ctx, page } = await open(browser, w, hh, preset);
      const T = `${w}-${preset}`;
      await page.click('.nav button[aria-label="Race"]');
      await page.waitForSelector('.race-view.on .rm-quick-go');
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/${tag}-menu-${preset}-${w}.png` });
      ok(`${T} home: Quick Race button in view`, await page.evaluate(() => { const b = document.querySelector('.race-view.on .rm-quick-go').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }));
      const prim = await primaries(page, '.race-view.on');
      ok(`${T} home: one primary`, prim.length === 1, prim.join(' | '));
      const c1 = await clipped(page, '.race-view.on');
      ok(`${T} home: nothing clipped`, !c1.length, c1.slice(0, 4).join('; '));
      // Events page
      await page.click('.race-view.on .rm-events-go');
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/${tag}-events-${preset}-${w}.png` });
      const c2 = await clipped(page, '.race-view.on');
      ok(`${T} events: nothing clipped`, !c2.length, c2.slice(0, 4).join('; '));
      const prim2 = await primaries(page, '.race-view.on');
      ok(`${T} events: no competing primary`, prim2.length <= 1, prim2.join(' | '));
      // sort by cash: displayed order descending
      await page.click('.race-view.on .rm-sort [data-sort="cash"]');
      await page.waitForTimeout(200);
      const cash = await page.evaluate(() => Array.from(document.querySelectorAll('.race-view.on .rm-rows .rm-row .rm-cash')).map((x) => +x.textContent.replace(/[$,]/g, '')));
      ok(`${T} Most Cash order matches the numbers shown`, cash.length > 2 && cash.every((v, i) => !i || cash[i - 1] >= v), cash.slice(0, 8).join(','));
      await page.click('.race-view.on .rm-sort [data-sort="rep"]');
      await page.waitForTimeout(200);
      const rep = await page.evaluate(() => Array.from(document.querySelectorAll('.race-view.on .rm-rows .rm-row .rm-rep')).map((x) => parseInt(x.textContent)));
      ok(`${T} Most Rep order matches the numbers shown`, rep.length > 2 && rep.every((v, i) => !i || rep[i - 1] >= v), rep.slice(0, 8).join(','));
      // pick a card a few rows down, open it, race it: the result's "Back to events" keeps sort, scroll and the open card
      const target = await page.evaluate(() => { const rows = Array.from(document.querySelectorAll('.race-view.on .rm-rows .rm-row')); const r = rows[Math.min(4, rows.length - 1)]; return r.dataset.event; });
      await page.evaluate((id) => document.querySelector(`.race-view.on .rm-row[data-event="${id}"] .rm-head`).scrollIntoView({ block: 'center' }), target);
      await page.click(`.race-view.on .rm-row[data-event="${target}"] .rm-head`);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${tag}-events-open-${preset}-${w}.png` });
      const before = await page.evaluate(() => ({ top: document.querySelector('.race-view.on .rm-evlist').scrollTop, sel: document.querySelector('.race-view.on .rm-row.sel')?.dataset.event, sort: document.querySelector('.race-view.on .rm-sort .chip.on')?.dataset.sort }));
      await page.click(`.race-view.on .rm-row[data-event="${target}"] .rm-go`);
      await page.waitForSelector('.racescreen');
      const named = await page.evaluate(() => document.querySelector('.racescreen .hud-mode')?.textContent);
      ok(`${T} named event keeps its own name in the HUD`, !!named && named !== 'Quick Race', named);
      await finishRace(page, { lateInto: 3 });
      await page.screenshot({ path: `${OUT}/${tag}-result-named-${preset}-${w}.png` });
      const rk = await page.evaluate(() => document.querySelector('.result .res-kicker')?.textContent);
      ok(`${T} named result titled with the event`, !!rk && rk !== 'Quick Race', rk);
      await page.click('.result .res-back');
      await page.waitForTimeout(700);
      const after = await page.evaluate(() => ({ top: document.querySelector('.race-view.on .rm-evlist').scrollTop, sel: document.querySelector('.race-view.on .rm-row.sel')?.dataset.event, sort: document.querySelector('.race-view.on .rm-sort .chip.on')?.dataset.sort, events: !document.querySelector('.race-view.on .rm-events').hidden }));
      ok(`${T} Back to events keeps the place`, after.events && after.sel === before.sel && after.sort === before.sort && Math.abs(after.top - before.top) < 40, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
      // home → Quick Race in ONE tap
      await page.click('.race-view.on .rm-back');
      await page.waitForTimeout(200);
      await page.click('.nav button[aria-label="Garage"]');
      await page.waitForTimeout(300);
      await page.click('.nav button[aria-label="Race"]');
      await page.waitForTimeout(300);
      await page.click('.race-view.on .rm-quick-go'); // the one tap
      await page.waitForSelector('.racescreen', { timeout: 3000 });
      ok(`${T} Quick Race starts in one tap from opening the menu`, true);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT}/${tag}-quick-start-${preset}-${w}.png` });
      const hud = await page.evaluate(() => ({ label: document.querySelector('.racescreen .hud-mode')?.textContent, tick: document.querySelector('.racescreen .ticker')?.textContent, aria: document.querySelector('.racescreen').getAttribute('aria-label') }));
      ok(`${T} Quick Race label at the start and in the HUD`, hud.label === 'Quick Race' && /Quick Race/.test(hud.tick || '') && /Quick Race/.test(hud.aria), JSON.stringify(hud));
      const c3 = await clipped(page, '.racescreen .hud');
      ok(`${T} HUD label not clipped`, !c3.length, c3.join('; '));
      await page.waitForFunction(() => window.__race && window.__race.countdown <= 0, null, { timeout: 15000 });
      await page.screenshot({ path: `${OUT}/${tag}-quick-hud-${preset}-${w}.png` });
      await finishRace(page, { lateInto: 2 });
      await page.screenshot({ path: `${OUT}/${tag}-result-quick-${preset}-${w}.png` });
      const res = await page.evaluate(() => ({ kicker: document.querySelector('.result .res-kicker')?.textContent, head: document.querySelector('.result .res-why')?.textContent, prim: Array.from(document.querySelectorAll('.result .btn.primary')).map((b) => b.textContent.trim()) }));
      ok(`${T} Quick Race label on the result`, res.kicker === 'Quick Race', JSON.stringify(res));
      ok(`${T} result headline names margin and cause`, /^(Won by|Lost by|[\d.]+ s behind) [\d.]+ ?s? ·|· /.test(res.head || ''), res.head);
      ok(`${T} result: one primary`, res.prim.length === 1, res.prim.join(' | '));
      const c4 = await clipped(page, '.result');
      ok(`${T} result: nothing clipped`, !c4.length, c4.slice(0, 4).join('; '));
      const btnsInView = await page.evaluate(() => { const b = document.querySelector('.result .res-rematch').getBoundingClientRect(); return b.bottom <= innerHeight; });
      ok(`${T} result: Rematch in view without scrolling`, btnsInView);
      // Rematch keeps the Quick Race label
      await page.click('.result .res-rematch');
      await page.waitForSelector('.racescreen .hud-mode');
      await page.waitForTimeout(200);
      const lab2 = await page.evaluate(() => document.querySelector('.racescreen .hud-mode')?.textContent);
      ok(`${T} Rematch keeps Quick Race`, lab2 === 'Quick Race', lab2);
      // a sloppy run (no shift taps: every shift on the limiter, no nitro): the loss card
      await finishRace(page, { lateInto: -1, nitro: false });
      await page.screenshot({ path: `${OUT}/${tag}-result-loss-${preset}-${w}.png` });
      const loss = await page.evaluate(() => ({ head: document.querySelector('.result .res-why')?.textContent, prim: Array.from(document.querySelectorAll('.result .btn.primary')).map((b) => b.textContent.trim()), place: document.querySelector('.result .place')?.textContent }));
      console.log(`      sloppy run: ${JSON.stringify(loss)}`);
      const c5 = await clipped(page, '.result');
      ok(`${T} sloppy-run result: nothing clipped, one primary`, !c5.length && loss.prim.length === 1, c5.join('; '));
      await ctx.close();
    }
  }
  await browser.close();
  const fails = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - fails}/${results.length} passed`);
  process.exitCode = fails ? 1 : 0;
})();
