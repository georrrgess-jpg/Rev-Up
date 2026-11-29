// 1.18 Mastery rank-up ceremony — contract (REWARDFX implements; MASTERY calls it after a race's results close).
import type { App } from './app';
import type { CarId } from '../data/tables';
import type { Tier } from '../data/masteryTiers';

export interface CeremonyReward { label: string; kind: 'plate' | 'glow' | 'rims' | 'livery' | 'legend' | 'cash' | 'crates' | 'scrap' | 'part' | 'other' }

/** A full-screen rank-up moment: the car under a spotlight wearing its new reward, the tier medal landing, the rewards
 *  listed, a "Wear it" / "Continue" choice. Resolves when the player closes it. Never blocks input for more than ~1 s
 *  before Continue works; reduced motion shows a still version. */
export function playMasteryCeremony(_app: App, _opts: { car: CarId; tier: Tier; title: string; rewards: CeremonyReward[]; onWear?: () => void }): Promise<void> {
  return Promise.resolve();
}
