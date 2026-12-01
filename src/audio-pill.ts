// "Tap to resume sound": a small self-contained pill shown when the game expects sound but the browser has the audio
// context suspended or interrupted (iOS after a call, Siri, another app's audio, or a return from the background,
// where sound may only restart from a tap). Top-centre under the status bar, above everything, never in the way of
// the controls for long: it goes as soon as sound runs again. Owned by the Audio workstream.

const ID = 'revup-sound-pill';
let el: HTMLButtonElement | null = null;
let onTap: (() => void) | null = null;

function build(): HTMLButtonElement {
  const style = document.createElement('style');
  style.textContent = `#${ID}{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 6px);transform:translate(-50%,-8px);z-index:2147483000;
display:flex;align-items:center;gap:7px;margin:0;padding:6px 12px 6px 10px;border:1px solid rgba(255,215,94,.55);border-radius:999px;
background:rgba(24,18,12,.94);color:#ffe7a3;font:600 12.5px/1.1 system-ui,-apple-system,sans-serif;letter-spacing:.01em;white-space:nowrap;
box-shadow:0 4px 14px rgba(0,0,0,.45);cursor:pointer;opacity:0;pointer-events:none;transition:opacity .18s,transform .18s;
-webkit-tap-highlight-color:transparent;touch-action:manipulation}
#${ID}.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}
#${ID} svg{width:15px;height:15px;flex:none}`;
  document.head.appendChild(style);
  const b = document.createElement('button');
  b.id = ID;
  b.type = 'button';
  b.setAttribute('aria-live', 'polite');
  b.setAttribute('aria-label', 'Sound is paused. Tap to resume sound');
  b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 6h3l4-3v10L5 10H2z"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.6 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg><span>Tap for sound</span>';
  let last = -1e9; // one tap fires touchend and click: act once
  const go = (e: Event) => { e.stopPropagation(); const now = performance.now(); if (now - last < 400) return; last = now; onTap?.(); };
  b.addEventListener('click', go);
  b.addEventListener('touchend', go, { passive: true });
  document.body.appendChild(b);
  return b;
}

/** Show or hide the pill; `tap` runs inside the tap (a user gesture, so it may resume the context). */
export function soundPill(show: boolean, tap?: () => void) {
  if (typeof document === 'undefined' || !document.body) return;
  if (tap) onTap = tap;
  if (!el) { if (!show) return; el = build(); }
  el.classList.toggle('on', show);
}

export const soundPillShown = () => !!el?.classList.contains('on');
