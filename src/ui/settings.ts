import { setMuted, sfx } from '../audio';
import { setMusicVolume, setSfxVolume } from '../audio-api';
import { exportText, importText } from '../core/save';
import { newGame } from '../core/state';
import type { App } from './app';
import { durationText, h } from './dom';
import { challengeSetting } from './heat'; // 1.29 Apex Heat

declare const __BUILD_TIME__: string;

export const install: { prompt: (() => Promise<void>) | null; installed: boolean } = { prompt: null, installed: false };

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function openSettings(app: App) {
  const game = app.game;
  app.sheet((close) => {
    const s = game.state;
    const toggle = (label: string, desc: string, get: () => boolean, set: (v: boolean) => void) => {
      const b = h('button', { class: 'toggle', role: 'switch', 'aria-checked': String(get()), 'aria-label': label });
      b.addEventListener('click', () => { set(!get()); b.setAttribute('aria-checked', String(get())); });
      // 1.16: the whole row is the tap target (a tap on the label used to do nothing)
      const row = h('div', { class: 'row toggle-row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, label), h('div', { class: 'd' }, desc)), b);
      row.addEventListener('click', (e) => { if (e.target !== b) b.click(); });
      return row;
    };
    /** A 0–10 step slider for one bus; applies live while dragging, saves on release. */
    const volume = (label: string, desc: string, key: 'musicVol' | 'sfxVol', def: number, apply: (v: number) => void, sample?: () => void) => {
      const cur = Math.round((game.state.settings[key] ?? def) * 10);
      const out = h('span', { class: 'num', style: 'min-width:3ch;text-align:right' }, String(cur));
      const r = h('input', { type: 'range', min: '0', max: '10', step: '1', value: String(cur), 'aria-label': `${label} volume`, style: 'width:130px;min-height:40px;accent-color:var(--accent,#ffb000)' }) as HTMLInputElement;
      const val = () => Number(r.value) / 10;
      r.setAttribute('aria-valuetext', cur ? `${cur * 10}%` : 'off');
      r.addEventListener('input', () => { out.textContent = r.value; r.setAttribute('aria-valuetext', Number(r.value) ? `${Number(r.value) * 10}%` : 'off'); apply(val()); });
      r.addEventListener('change', () => { game.setSetting(key, val()); sample?.(); });
      return h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, label), h('div', { class: 'd' }, desc)), r, out);
    };
    const ta = h('textarea', { 'aria-label': 'Save code', placeholder: 'Paste a save code here to import it' });
    const offline = app.offlineReady
      ? '✓ Offline play is ready. Rev Up opens and plays without a connection.'
      : 'Offline play is getting ready. Keep the game open for a moment while online.';
    let installHelp: HTMLElement;
    if (standalone()) installHelp = h('p', {}, 'Running as an installed app.');
    else if (isIOS()) installHelp = h('p', {}, 'On iPhone: in Safari tap Share → Add to Home Screen → turn on “Open as Web App” when offered → Add.');
    else if (install.prompt) installHelp = h('div', {}, h('p', {}, 'Install Rev Up for full-screen play and quick launch.'), h('button', { class: 'btn primary', onclick: () => install.prompt?.() }, 'Install app'));
    else installHelp = h('p', {}, 'On Android: open the browser menu (⋮) → Install app (or Add to Home screen). On iPhone: Safari Share → Add to Home Screen → Open as Web App → Add.');

    return h('div', {},
      h('button', { class: 'btn sm close', onclick: close }, 'Close'),
      h('h2', {}, 'Settings'),
      toggle('Sound', 'All sound: music, engines and effects', () => !game.state.settings.muted, (v) => { game.setSetting('muted', !v); setMuted(!v); }),
      volume('Music', 'The Rev Up soundtrack', 'musicVol', 0.7, setMusicVolume),
      volume('Effects', 'Engines, merges, nitro and timing cues', 'sfxVol', 1, setSfxVolume, () => sfx.cash()),
      toggle('Reduced motion', 'Shorter, calmer animations', () => game.state.settings.reducedMotion, (v) => { game.setSetting('reducedMotion', v); document.documentElement.classList.toggle('reduced', v); }),
      toggle('Boost zone cue', 'A beep when a boost zone opens', () => game.state.settings.nitroCue, (v) => game.setSetting('nitroCue', v)),
      toggle('Lighter race effects', 'Fewer particles and glows, no speed streaks: smoother on older phones', () => !!game.state.settings.lightFx, (v) => game.setSetting('lightFx', v)),
      challengeSetting(app), // 1.29 Apex Heat: Relaxed / Competitive / Brutal
      h('h3', {}, 'Install'),
      installHelp,
      h('p', {}, offline),
      h('button', { class: 'btn wide', onclick: () => { close(); void import('./intro').then((m) => m.runIntro(app, { replay: true })); } }, 'Watch the intro'),
      app.updateReady ? h('button', { class: 'btn primary', onclick: () => { game.saveNow(); app.updateReady?.(); } }, 'Update ready — reload') : null,
      h('h3', {}, 'Move your save'),
      h('p', {}, 'Safari and the Home Screen app can keep separate saves. Copy the code from one and import it in the other.'),
      ta,
      h('div', { class: 'fams', style: 'margin-top:8px' },
        h('button', { class: 'btn sm', onclick: async () => {
          game.saveNow();
          const code = exportText(game.state);
          ta.value = code;
          try { await navigator.clipboard.writeText(code); app.toast('Save code copied'); } catch { ta.select(); app.toast('Save code ready — copy it from the box'); }
        } }, 'Export'),
        h('button', { class: 'btn sm', onclick: () => {
          const blob = new Blob([exportText(game.state)], { type: 'text/plain' });
          const a = h('a', { href: URL.createObjectURL(blob), download: 'rev-up-save.txt' });
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        } }, 'Download'),
        h('button', { class: 'btn sm', onclick: () => {
          const st = importText(ta.value);
          if (!st) { app.toast('That code could not be read'); return; }
          if (!confirm('Replace this garage with the imported save?')) return;
          game.replaceState(st);
          close();
          location.reload();
        } }, 'Import')),
      h('h3', {}, 'Your run'),
      h('p', {}, `Active time ${durationText(s.activeS)} · ${s.stats.races} races · ${s.stats.wins} wins · ${s.stats.fusions} fusions · ${s.stats.mints} Mint · ${s.stats.polished} Polished`),
      h('p', { style: 'font-size:12px' }, `Build ${__BUILD_TIME__.slice(0, 16).replace('T', ' ')} · save v${s.v}`),
      h('button', { class: 'btn sm danger', onclick: () => {
        if (!confirm('Start over? This erases this garage on this device.')) return;
        const fresh = newGame(Date.now());
        game.replaceState(fresh);
        location.reload();
      } }, 'Start over'),
    );
  });
}
