// The loyalty stamp card: one stamp per qualifying visit; enough stamps make one reward service free.
import type { LoyaltyProgram, QuoteLine } from './types';

export const isLoyaltyOn = (p: LoyaltyProgram | undefined): p is LoyaltyProgram =>
  !!p && p.enabled && !!p.rewardServiceId && p.stampsRequired > 0;

/** Whether a bill earns a stamp. A bill that uses the reward does not earn one. */
export function earnsStamp(p: LoyaltyProgram, lines: Pick<QuoteLine, 'components'>[], redeemed: boolean): boolean {
  if (redeemed) return false;
  const services = lines.flatMap((l) => l.components.map((c) => c.serviceId));
  return p.qualifyingServiceIds.length ? services.some((id) => p.qualifyingServiceIds.includes(id)) : services.length > 0;
}

export const canRedeem = (p: LoyaltyProgram | undefined, stamps: number) => isLoyaltyOn(p) && stamps >= p.stampsRequired;

/** "Collect 9 stamps, get a free Haircut." */
export function describeLoyalty(p: LoyaltyProgram, rewardName: string) {
  return `Collect ${p.stampsRequired} ${p.stampsRequired === 1 ? 'stamp' : 'stamps'}, get a free ${rewardName}.`;
}
