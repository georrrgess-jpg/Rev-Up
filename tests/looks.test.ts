// 1.26 Custom Garage: two named looks per car (save slots, switching, the race wearing the active look), the accent
// colour, share codes and save compatibility.
import { describe, expect, it } from 'vitest';
import * as L from '../src/core/looks';
import { carStyle, resetLook } from '../src/core/style';
import { decodeSave, encodeSave } from '../src/core/save';
import { type GameState, migrate, newGame } from '../src/core/state';
import { tierReward } from '../src/core/mastery';

function garage(): GameState {
  const s = newGame(0, 3);
  s.owned = ['junker', 'beater'];
  s.activeCar = 'beater';
  s.owns = ['paint:signal', 'paint:midnight', 'wheel:fivespoke', 'wheel:dish', 'livery:stripes', 'kit:spoiler:lip', 'kit:spoiler:ducktail'];
  s.paints.beater = '#c8231f';
  s.style.beater = { wheel: 'fivespoke', livery: 'stripes', kit: { spoiler: 'lip' } };
  return s;
}
const roundTrip = (s: GameState) => migrate(JSON.parse(JSON.stringify(s)))!;

describe('two looks per car', () => {
  it('a car that never switched has one look in both slots, named Look A / Look B', () => {
    const s = garage();
    expect(L.activeLook(s, 'beater')).toBe(0);
    expect(L.lookName(s, 'beater', 0)).toBe('Look A');
    expect(L.lookName(s, 'beater', 1)).toBe('Look B');
    expect(L.lookSaved(s, 'beater', 1)).toBe(false);
    expect(L.lookSnap(s, 'beater', 1)).toEqual(L.lookSnap(s, 'beater', 0));
  });

  it('switching keeps the old look in its slot and puts the other on the car', () => {
    const s = garage();
    expect(L.switchLook(s, 'beater', 1)).toEqual([]);
    expect(L.activeLook(s, 'beater')).toBe(1);
    // Look B starts as a copy; change it
    s.paints.beater = '#1b2b57';
    s.style.beater = { wheel: 'dish', accent: '#36f0d0', kit: { spoiler: 'ducktail' } };
    L.switchLook(s, 'beater', 0);
    expect(s.paints.beater).toBe('#c8231f');
    expect(s.style.beater).toEqual({ wheel: 'fivespoke', livery: 'stripes', kit: { spoiler: 'lip' } });
    expect(L.lookSnap(s, 'beater', 1)).toEqual({ paint: '#1b2b57', style: { wheel: 'dish', accent: '#36f0d0', kit: { spoiler: 'ducktail' } } });
    L.switchLook(s, 'beater', 1);
    expect(s.paints.beater).toBe('#1b2b57');
    expect(s.style.beater?.wheel).toBe('dish');
    expect(s.looks?.beater?.saved[1]).toBeNull(); // the active look lives on the car, never twice
  });

  it('the race draws the active look: carStyle and the paint follow the switch', () => {
    const s = garage();
    L.saveLookTo(s, 'beater', 1);
    L.switchLook(s, 'beater', 1);
    s.style.beater = { wheel: 'dish', accent: '#f5c518' };
    s.paints.beater = '#1b2b57';
    expect(carStyle(s, 'beater')).toMatchObject({ wheel: 'dish', accent: '#f5c518' });
    L.switchLook(s, 'beater', 0);
    const st = carStyle(s, 'beater');
    expect(st.wheel).toBe('fivespoke');
    expect(st.accent).toBeUndefined();
    expect(s.paints.beater).toBe('#c8231f');
    expect(L.lookDraw(s, 'beater', 1)).toMatchObject({ paint: '#1b2b57', style: { wheel: 'dish', accent: '#f5c518' } });
  });

  it('save the current look into the other slot; the active slot is already live', () => {
    const s = garage();
    expect(L.saveLookTo(s, 'beater', 0)).toEqual([]);
    expect(s.looks).toBeUndefined();
    L.saveLookTo(s, 'beater', 1);
    expect(L.lookSaved(s, 'beater', 1)).toBe(true);
    s.style.beater!.wheel = 'dish';
    expect(L.lookSnap(s, 'beater', 1).style.wheel).toBe('fivespoke'); // a copy, not a reference
  });

  it('restoration stages stay with the car, not the look', () => {
    const s = garage();
    s.owned.push('junker');
    s.style.junker = { restore: 2, wheel: 'dish' };
    L.switchLook(s, 'junker', 1);
    s.style.junker!.wheel = 'fivespoke';
    L.switchLook(s, 'junker', 0);
    expect(s.style.junker).toEqual({ restore: 2, wheel: 'dish' });
    expect(L.lookSnap(s, 'junker', 1).style).not.toHaveProperty('restore');
  });

  it('names are short, trimmed and fall back to the default', () => {
    const s = garage();
    L.renameLook(s, 'beater', 1, '   Night   Run  ');
    expect(L.lookName(s, 'beater', 1)).toBe('Night Run');
    L.renameLook(s, 'beater', 0, 'A really long look name here');
    expect(L.lookName(s, 'beater', 0).length).toBeLessThanOrEqual(L.LOOK_NAME_MAX);
    L.renameLook(s, 'beater', 1, '   ');
    expect(L.lookName(s, 'beater', 1)).toBe('Look B');
    expect(L.renameLook(s, 'super', 0, 'x')[0].type).toBe('invalid'); // not owned
  });

  it('looks are appearance only: switching never touches parts, cash or eligibility', () => {
    const s = garage();
    const before = JSON.stringify({ cash: s.cash, installed: s.installed, owned: s.owned, activeCar: s.activeCar, owns: s.owns });
    L.switchLook(s, 'beater', 1);
    L.switchLook(s, 'beater', 0);
    expect(JSON.stringify({ cash: s.cash, installed: s.installed, owned: s.owned, activeCar: s.activeCar, owns: s.owns })).toBe(before);
  });
});

describe('accent colour', () => {
  it('is free from the list, reaches carStyle and goes with Reset', () => {
    const s = garage();
    expect(L.applyAccent(s, 'beater', '#bad000')[0].type).toBe('invalid');
    L.applyAccent(s, 'beater', '#c9a24a');
    expect(carStyle(s, 'beater').accent).toBe('#c9a24a');
    resetLook(s, 'beater');
    expect(carStyle(s, 'beater').accent).toBeUndefined();
  });
});

describe('saves', () => {
  it('looks, names and accents round-trip through the save', () => {
    const s = garage();
    L.applyAccent(s, 'beater', '#36f0d0');
    L.renameLook(s, 'beater', 0, 'Street');
    L.saveLookTo(s, 'beater', 1);
    L.switchLook(s, 'beater', 1);
    L.renameLook(s, 'beater', 1, 'Night Run');
    s.paints.beater = '#1b2b57';
    const back = decodeSave(encodeSave(s))!;
    expect(back).not.toBeNull();
    expect(back.looks).toEqual(s.looks);
    expect(back.style.beater?.accent).toBe('#36f0d0');
    expect(L.lookName(back, 'beater', 1)).toBe('Night Run');
    expect(L.lookSnap(back, 'beater', 0)).toEqual(L.lookSnap(s, 'beater', 0));
    const m = roundTrip(s);
    expect(m.looks).toEqual(s.looks);
  });

  it('an old save (no looks) loads unchanged with one look = the current style', () => {
    const s = garage();
    const old = JSON.parse(JSON.stringify(s));
    delete old.looks;
    const m = migrate(old)!;
    expect(m).not.toBeNull();
    expect(m.looks).toBeUndefined();
    expect(m.style.beater).toEqual(s.style.beater);
    expect(L.lookSnap(m, 'beater', 0)).toEqual({ paint: '#c8231f', style: { wheel: 'fivespoke', livery: 'stripes', kit: { spoiler: 'lip' } } });
    expect(L.lookSnap(m, 'beater', 1)).toEqual(L.lookSnap(m, 'beater', 0));
  });

  it('malformed looks are dropped, never fatal', () => {
    const s = garage();
    const bad = JSON.parse(JSON.stringify(s));
    bad.looks = { beater: { active: 7, names: [42, 'x'.repeat(80)], saved: ['nope', { paint: 'red', style: { wheel: 5, kit: { spoiler: 'nope', hood: 'x' } } }] }, super: { active: 1, saved: [] }, junk: 3 };
    bad.style.beater.accent = '#123456';
    const m = migrate(bad)!;
    expect(m).not.toBeNull();
    expect(m.looks?.super).toBeUndefined(); // not owned
    expect(m.looks?.beater?.active).toBe(0);
    expect(m.looks?.beater?.saved[1]).toEqual({ style: {} });
    expect(L.lookName(m, 'beater', 1).length).toBeLessThanOrEqual(L.LOOK_NAME_MAX);
    expect(m.style.beater?.accent).toBeUndefined();
    const m2 = migrate({ ...JSON.parse(JSON.stringify(s)), looks: 'x' })!;
    expect(m2.looks).toBeUndefined();
  });
});

describe('share codes', () => {
  it('round-trip a look and stay short', () => {
    const snap: L.LookSnap = { paint: '#1b2b57', style: { wheel: 'dish', livery: 'stripes', material: 'metallic', accent: '#36f0d0', kit: { spoiler: 'ducktail', skirts: 'street', badge: 'm-tempest' } } };
    const code = L.encodeLook(snap);
    expect(code.startsWith('RV-')).toBe(true);
    expect(code.length).toBeLessThan(36);
    expect(L.decodeLook(code)).toEqual(snap);
    expect(L.decodeLook(code.toLowerCase().replace('rv-', 'RV-'))).toBeNull(); // case matters inside the code
    expect(L.decodeLook(` ${code.replace(/-/g, ' ')} `)).toEqual(snap); // spaces / dashes between groups are fine
    expect(L.decodeLook(L.encodeLook({ style: {} }))).toEqual({ style: {} });
  });

  it('reject junk and a broken checksum', () => {
    expect(L.decodeLook('')).toBeNull();
    expect(L.decodeLook('hello world')).toBeNull();
    const code = L.encodeLook({ paint: '#c8231f', style: { wheel: 'fivespoke' } });
    const last = code[code.length - 1];
    expect(L.decodeLook(code.slice(0, -1) + (last === 'A' ? 'B' : 'A'))).toBeNull();
  });

  it('wearing a code fits owned pieces only and lists the rest (nothing free)', () => {
    const s = garage();
    const snap: L.LookSnap = { paint: '#ece2c6', style: { wheel: 'wire', accent: '#c9a24a', kit: { spoiler: 'ducktail', arches: 'widebody' } } };
    const cash = s.cash;
    const fit = L.lookFit(s, 'beater', snap);
    expect(fit.wearable.style).toEqual({ accent: '#c9a24a', kit: { spoiler: 'ducktail' } });
    expect(fit.wearable.paint).toBeUndefined(); // Fresh Cream not bought
    expect(fit.missing).toEqual(expect.arrayContaining(['Wire wheels', 'Widebody flares', 'Fresh Cream']));
    L.wearLook(s, 'beater', snap);
    expect(s.style.beater).toEqual({ accent: '#c9a24a', kit: { spoiler: 'ducktail' } });
    expect(s.paints.beater).toBeUndefined();
    expect(s.cash).toBe(cash);
    expect(s.owns).not.toContain('wheel:wire');
  });

  it("another car's mastery piece never comes across", () => {
    const s = garage();
    const piece = tierReward('tempest', 'bronze').items[0];
    s.owns.push(piece.id);
    const fit = L.lookFit(s, 'beater', { style: { kit: { [piece.slot]: piece.value } } });
    expect(fit.wearable.style.kit).toBeUndefined();
  });
});

describe('paint choices', () => {
  it('lists factory, owned colours to wear, colours to buy and finishes to earn with how', () => {
    const s = garage();
    const c = L.paintChoices(s, 'beater');
    expect(c[0]).toMatchObject({ value: null, ready: true });
    expect(c.find((x) => x.name === 'Signal Red')).toMatchObject({ ready: true });
    expect(c.find((x) => x.name === 'Fresh Cream')?.item?.id).toBe('paint:cream');
    expect(c.find((x) => x.name === 'Crown Teal')).toMatchObject({ ready: false, how: expect.any(String) });
    expect(L.paintAllowed(s, 'beater', '#c8231f')).toBe(true);
    expect(L.paintAllowed(s, 'beater', '#127c8a')).toBe(false);
  });
});
