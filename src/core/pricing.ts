import { allocate, percentOf, roundMoney } from './money';
import type {
  CartItem, Customer, Deal, DiscountRule, ManualDiscount, Quote, QuoteLine, Service, Settings,
} from './types';

export class RuleError extends Error {}

const within = (today: string, start: string | null, end: string | null) =>
  (!start || today >= start) && (!end || today <= end);

export function dealOriginal(deal: Deal, services: Service[]): number {
  return deal.items.reduce((sum, item) => {
    const service = services.find((s) => s.id === item.serviceId);
    return sum + (service ? service.price * item.quantity : 0);
  }, 0);
}

/** Price of one deal on a given salon-local date. Never below zero or above the original. */
export function dealPrice(deal: Deal, services: Service[], today: string, precision = 3): number {
  const original = dealOriginal(deal, services);
  let price = original;
  if (deal.discountType === 'fixed') price = original - deal.discountValue;
  if (deal.discountType === 'percent') price = original - percentOf(original, deal.discountValue, precision);
  if (deal.discountType === 'price') price = deal.discountValue;
  if (deal.promoPrice !== null && within(today, deal.promoStart, deal.promoEnd)) {
    price = Math.min(price, deal.promoPrice);
  }
  return Math.max(0, Math.min(original, roundMoney(price, precision)));
}

export function isDealAvailable(deal: Deal, services: Service[], today: string): boolean {
  return (
    deal.active && within(today, deal.startDate, deal.endDate) && deal.items.length > 0 &&
    deal.items.every((i) => services.some((s) => s.id === i.serviceId && s.active))
  );
}

export function ruleMatches(rule: DiscountRule, customer: Customer, amount: number, today: string): boolean {
  if (!rule.active || !within(today, rule.startDate, rule.endDate) || amount < rule.minAmount) return false;
  const visit = customer.totalVisits + 1; // the visit being billed now
  switch (rule.condition) {
    case 'every': return true;
    case 'first_visit': return customer.totalVisits === 0;
    case 'min_visits': return visit >= rule.threshold;
    case 'every_nth_visit': return rule.threshold > 0 && visit % rule.threshold === 0;
    case 'min_spend': return customer.totalSpent >= rule.threshold;
    case 'selected_customers': return rule.customerIds.includes(customer.id);
  }
}

/** Only ever one customer rule per bill: highest priority first, then the larger saving. */
export function bestRule(
  rules: DiscountRule[], customer: Customer, amount: number, today: string, precision: number,
): { rule: DiscountRule; amount: number } | null {
  const eligible = rules
    .filter((r) => ruleMatches(r, customer, amount, today))
    .map((rule) => {
      let value = rule.type === 'percent' ? percentOf(amount, rule.value, precision) : rule.value;
      if (rule.maxDiscount !== null) value = Math.min(value, rule.maxDiscount);
      return { rule, amount: Math.max(0, Math.min(value, amount)) };
    })
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.rule.priority - a.rule.priority || b.amount - a.amount);
  return eligible[0] ?? null;
}

export function buildQuote(input: {
  items: CartItem[]; services: Service[]; deals: Deal[]; rules: DiscountRule[];
  customer: Customer | null; manual: ManualDiscount; settings: Settings; today: string;
  /** The reward service to give free with loyalty stamps; checked by the caller. */
  redeem?: string | null;
}): Quote {
  const { items, services, deals, rules, customer, manual, settings, today, redeem } = input;
  const precision = settings.precision;

  const lines: (QuoteLine & { percentBp: number })[] = items.map((item) => {
    const quantity = item.quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new RuleError('Quantity must be a whole number from 1 to 99.');
    }
    if (item.type === 'service') {
      const service = services.find((s) => s.id === item.id);
      if (!service || !service.active) throw new RuleError('A selected service is no longer available.');
      const original = service.price * quantity;
      return {
        type: 'service', refId: service.id, name: service.name, quantity, unitPrice: service.price,
        original, dealDiscount: 0, loyaltyDiscount: 0, net: original, percentBp: 0,
        components: [{ serviceId: service.id, name: service.name, quantity, unitPrice: service.price }],
      };
    }
    const deal = deals.find((d) => d.id === item.id);
    if (!deal || !isDealAvailable(deal, services, today)) {
      throw new RuleError('A selected deal is no longer available.');
    }
    const unit = dealOriginal(deal, services);
    const price = dealPrice(deal, services, today, precision);
    const usesPercent =
      deal.discountType === 'percent' && price === unit - percentOf(unit, deal.discountValue, precision);
    return {
      type: 'deal', refId: deal.id, name: deal.name, quantity, unitPrice: unit,
      original: unit * quantity, dealDiscount: (unit - price) * quantity, loyaltyDiscount: 0, net: price * quantity,
      percentBp: usesPercent ? deal.discountValue : 0,
      components: deal.items.map((i) => {
        const s = services.find((x) => x.id === i.serviceId)!;
        return { serviceId: s.id, name: s.name, quantity: i.quantity * quantity, unitPrice: s.price };
      }),
    };
  });

  // Loyalty reward: one unit of the reward service, taken as its own service line, is free.
  let loyaltyRewardName: string | null = null;
  if (redeem) {
    const line = lines.find((l) => l.type === 'service' && l.refId === redeem);
    if (!line) {
      const name = services.find((s) => s.id === redeem)?.name ?? 'the reward service';
      throw new RuleError(`Add ${name} to the bill on its own (not in a deal) to give it free.`);
    }
    line.loyaltyDiscount = line.unitPrice;
    line.net -= line.unitPrice;
    loyaltyRewardName = line.name;
  }
  const loyaltyDiscount = lines.reduce((a, l) => a + l.loyaltyDiscount, 0);

  const subtotal = lines.reduce((a, l) => a + l.original, 0);
  const order = settings.customerDiscountOrder;
  let dealDiscount = lines.reduce((a, l) => a + l.dealDiscount, 0);
  const base = (order === 'before_deal' ? subtotal : subtotal - dealDiscount) - loyaltyDiscount;
  const chosen = customer && customer.status === 'active'
    ? bestRule(rules, customer, base, today, precision) : null;
  const customerDiscount = chosen?.amount ?? 0;

  if (order === 'before_deal' && customerDiscount > 0) {
    // Percentage deals are worked out on what is left after the customer discount.
    const shares = allocate(customerDiscount, lines.map((l) => l.original - l.loyaltyDiscount));
    lines.forEach((l, i) => {
      if (!l.percentBp) return;
      l.dealDiscount = percentOf(l.original - shares[i], l.percentBp, precision);
      l.net = l.original - l.dealDiscount;
    });
    dealDiscount = lines.reduce((a, l) => a + l.dealDiscount, 0);
  }

  const afterRules = Math.max(0, subtotal - dealDiscount - loyaltyDiscount - customerDiscount);
  let manualDiscount = 0;
  if (manual && manual.value > 0) {
    if (manual.type === 'percent' && manual.value > 10000) throw new RuleError('A discount cannot exceed 100%.');
    manualDiscount = manual.type === 'percent' ? percentOf(afterRules, manual.value, precision) : manual.value;
    manualDiscount = Math.min(roundMoney(manualDiscount, precision), afterRules);
  }

  const net = afterRules - manualDiscount;
  const rate = settings.taxRate;
  const tax = rate <= 0 ? 0 : settings.taxInclusive
    ? roundMoney(net - (net * 10000) / (10000 + rate), precision)
    : percentOf(net, rate, precision);

  return {
    lines: lines.map(({ percentBp, ...line }) => line),
    subtotal, dealDiscount, loyaltyDiscount, loyaltyRewardName,
    customerDiscount: Math.min(customerDiscount, subtotal - dealDiscount - loyaltyDiscount),
    manualDiscount,
    customerRuleId: chosen?.rule.id ?? null,
    customerRuleName: chosen?.rule.name ?? null,
    discountOrder: order,
    tax, taxRate: rate, taxInclusive: settings.taxInclusive,
    total: settings.taxInclusive ? net : net + tax,
  };
}
