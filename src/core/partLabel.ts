// 1.21 One name for a part everywhere: "T6 Engine", or a signature part's own name, "T6 Bastion Big-Block V8".
// Every label helper and inline part name goes through this, so a signature part is always named.
import { SIGS } from '../data/signature';
import { FAMILIES } from '../data/tables';
import type { Part } from './state';

type Labelled = Pick<Part, 'f' | 't'> & Partial<Pick<Part, 'q' | 'x'>>;

const Q_WORD = { mint: 'Mint', polished: 'Polished' } as const;

/** "T6 Engine" / "T6 Bastion Big-Block V8"; with `quality`, the existing suffix style: ' · Mint' (dot), ' (Mint)'
 *  (paren) or ', Mint' (comma). Standard parts get no suffix. */
export function partLabel(p: Labelled, quality?: 'dot' | 'paren' | 'comma'): string {
  const base = `T${p.t} ${p.x && SIGS[p.x] ? SIGS[p.x].name : FAMILIES[p.f].name}`;
  if (!quality || !p.q || p.q === 'std') return base;
  const w = Q_WORD[p.q];
  return quality === 'dot' ? `${base} · ${w}` : quality === 'paren' ? `${base} (${w})` : `${base}, ${w}`;
}

/** The name without the tier: "Engine" / "Bastion Big-Block V8". */
export const partKind = (p: Pick<Part, 'f'> & Partial<Pick<Part, 'x'>>) => (p.x && SIGS[p.x] ? SIGS[p.x].name : FAMILIES[p.f].name);
