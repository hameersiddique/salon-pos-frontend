// Sample data for demo mode. Everything is generated relative to today.
import { shiftFor } from '../core/attendance';
import { DEFAULT_SETTINGS } from '../core/defaults';
import { DEFAULT_ROLES } from '../core/permissions';
import { buildQuote } from '../core/pricing';
import type {
  AttendanceRecord, AuditLog, Customer, Deal, DiscountRule, Expense, Product, Role, Service, Settings,
  Staff, StaffDay, Transaction,
} from '../core/types';
import { addDays, dayKey, localToUtc, weekday } from '../core/util';

export type DemoUser = {
  id: string; name: string; email: string; password: string; isSuperAdmin: boolean; staffId: string | null;
};

export type DemoDb = {
  version: number; settings: Settings; users: DemoUser[]; roles: Role[]; staff: Staff[];
  services: Service[]; deals: Deal[]; rules: DiscountRule[]; customers: Customer[];
  transactions: (Transaction & { idempotencyKey?: string })[];
  attendance: AttendanceRecord[]; expenses: Expense[]; products: Product[];
  devices: { id: string; name: string; type: 'generic' | 'zkteco' | 'simulator'; serialNumber: string; active: boolean; lastSeenAt: string | null }[];
  mappings: { id: string; deviceId: string; deviceUserId: string; staffId: string }[];
  notifications: { id: string; type: string; title: string; body: string; createdAt: string; permission: string | null; readBy: string[] }[];
  /** CNIC card images, keyed "staffId:kind". */
  documents: Record<string, string>;
  audit: AuditLog[]; seq: number; sessionUserId: string | null;
};

export const DEMO_VERSION = 4;

export function createSeed(now = new Date()): DemoDb {
  const settings: Settings = { ...DEFAULT_SETTINGS, salonName: 'Demo Gents Salon', address: 'Block 1, Farwaniya, Kuwait', phone: '+965 2222 0000' };
  const tz = settings.timezone;
  const today = dayKey(now, tz);
  const stamp = now.toISOString();
  let seed = 7;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];

  const services: Service[] = ([
    ['s1', 'Haircut', 3000, 30], ['s2', 'Beard trim', 1500, 15], ['s3', 'Hair styling', 2000, 20],
    ['s4', 'Facial', 3000, 30], ['s5', 'Hair colouring', 6000, 60], ['s6', 'Hair treatment', 5000, 45],
    ['s7', 'Hot towel shave', 2500, 25], ['s8', 'Head massage', 2000, 15],
  ] as const).map(([id, name, price, durationMin]) => ({
    id, name, price, durationMin, description: '', active: true, createdAt: stamp, updatedAt: stamp,
  }));

  const baseDeal = { promoPrice: null, promoStart: null, promoEnd: null, startDate: null, endDate: null, maxTotalUses: null, maxUsesPerCustomer: null, active: true };
  const deals: Deal[] = [
    { ...baseDeal, id: 'd1', name: 'Premium Grooming Package', description: 'Haircut, beard and facial', discountType: 'fixed', discountValue: 1000,
      items: [{ serviceId: 's1', quantity: 1 }, { serviceId: 's2', quantity: 1 }, { serviceId: 's4', quantity: 1 }] },
    { ...baseDeal, id: 'd2', name: 'Cut and Beard', description: 'The regular visit', discountType: 'percent', discountValue: 1000,
      items: [{ serviceId: 's1', quantity: 1 }, { serviceId: 's2', quantity: 1 }] },
    { ...baseDeal, id: 'd3', name: 'Weekend Refresh', description: 'Shave and head massage', discountType: 'price', discountValue: 3500,
      items: [{ serviceId: 's7', quantity: 1 }, { serviceId: 's8', quantity: 1 }] },
  ];

  const baseRule = { threshold: 0, customerIds: [], minAmount: 0, maxDiscount: null, startDate: null, endDate: null, active: true };
  const rules: DiscountRule[] = [
    { ...baseRule, id: 'r1', name: 'Registered customer 5%', type: 'percent', value: 500, condition: 'every', priority: 0 },
    { ...baseRule, id: 'r2', name: 'Every 5th visit, 2.000 off', type: 'fixed', value: 2000, condition: 'every_nth_visit', threshold: 5, priority: 1 },
  ];

  const roles: Role[] = DEFAULT_ROLES.map((r, i) => ({ id: `role${i + 1}`, ...r }));
  const person = (id: string, name: string, designation: string, roleId: string, userId: string | null, phone: string, cnic: string, schedule: StaffDay[] | null): Staff => ({
    id, name, designation, phone, email: `${name.split(' ')[0].toLowerCase()}@salon.local`, address: '', photo: '', cnic,
    joiningDate: addDays(today, -200), salary: 250000, status: 'active', schedule, hasCnicFront: false, hasCnicBack: false,
    userId, portalEnabled: !!userId, roleIds: [roleId], grants: [], denies: [], createdAt: stamp,
  });
  const week = (days: number[], start: string, end: string) => days.map((day) => ({ day, start, end }));
  const staff = [
    person('st1', 'Yousef Karim', 'Receptionist', 'role1', 'u2', '+96590000001', '35202-1234567-1', null),
    // A morning barber who also works Fridays, and an evening barber with Sundays off.
    person('st2', 'Ahmed Saleh', 'Senior barber', 'role2', null, '+96590000002', '42101-2345678-3', week([1, 2, 3, 4, 5, 6], '09:00', '17:00')),
    person('st3', 'Bilal Hassan', 'Barber', 'role2', null, '+96590000003', '61101-3456789-5', week([1, 2, 3, 4, 6], '14:00', '23:00')),
  ];
  const users: DemoUser[] = [
    { id: 'u1', name: 'Super Admin', email: 'admin@salon.local', password: 'Admin@12345', isSuperAdmin: true, staffId: null },
    { id: 'u2', name: 'Yousef Karim', email: 'reception@salon.local', password: 'Staff@12345', isSuperAdmin: false, staffId: 'st1' },
  ];

  const names = ['Khalid Al-Mutairi', 'Fahad Al-Enezi', 'Omar Nasser', 'Sami Haddad', 'Ravi Menon', 'Hamad Al-Ajmi', 'John Mathew',
    'Tariq Aziz', 'Nawaf Al-Rashidi', 'Imran Sheikh', 'Waleed Fouad', 'Jassim Al-Shammari', 'Arun Das', 'Majed Al-Harbi',
    'Hassan Ali', 'Bader Al-Sabah', 'Peter George', 'Ziad Mansour', 'Mohamed Adel', 'Saud Al-Dosari', 'Kareem Said', 'Faisal Noor'];
  const customers: Customer[] = names.map((name, i) => ({
    id: `c${i + 1}`, name, phone: `+9655${String(5010000 + i * 137).padStart(7, '0')}`, status: 'active',
    totalVisits: 0, totalSpent: 0, lastVisitAt: null, notes: '',
    createdAt: localToUtc(addDays(today, -60 + Math.floor(i * 2.6)), '11:00', tz).toISOString(),
  }));

  const transactions: Transaction[] = [];
  let seq = 0;
  for (let offset = 60; offset >= 0; offset--) {
    const day = addDays(today, -offset);
    if (!settings.workingDays.includes(weekday(day))) continue;
    const count = 2 + Math.floor(rand() * 5);
    const times = Array.from({ length: count }, () => 10 * 60 + Math.floor(rand() * 11 * 60)).sort((a, b) => a - b);
    for (const minutes of times) {
      const at = localToUtc(day, `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`, tz);
      if (at > now) continue;
      const eligible = customers.filter((c) => c.createdAt <= at.toISOString());
      if (!eligible.length) continue;
      const customer = pick(eligible);
      const items = rand() < 0.55
        ? [{ type: 'deal' as const, id: pick(deals).id, quantity: 1 }]
        : [{ type: 'service' as const, id: pick(services).id, quantity: 1 }];
      const quote = buildQuote({ items, services, deals, rules, customer, manual: null, settings, today: day });
      seq += 1;
      const cashier = rand() < 0.75 ? users[1] : users[0];
      const barber = pick(staff.slice(1));
      transactions.push({
        ...quote, id: `t${seq}`, number: `TXN-${day.replace(/-/g, '')}-${String(seq).padStart(5, '0')}`,
        receiptNo: `R-${String(seq).padStart(6, '0')}`, createdAt: at.toISOString(), customerId: customer.id,
        customerName: customer.name, customerPhone: customer.phone, staffUserId: cashier.id, staffName: cashier.name,
        servedByStaffId: barber.id, servedByName: barber.name,
        paymentMethod: pick(['cash', 'card', 'card', 'online']), paymentStatus: 'paid', amountReceived: quote.total,
        change: 0, reference: '', status: 'completed', refunded: 0, refunds: [], manualReason: '', cancelReason: '', printCount: 1,
      });
      customer.totalVisits += 1;
      customer.totalSpent += quote.total;
      customer.lastVisitAt = at.toISOString();
    }
  }

  const attendance: AttendanceRecord[] = [];
  for (let offset = 20; offset >= 0; offset--) {
    const day = addDays(today, -offset);
    for (const s of staff) {
      const shift = shiftFor(s, day, settings);
      if (!shift || rand() < 0.08) continue;
      const late = Math.floor(rand() * 30) - 8;
      const checkIn = new Date(shift.startAt.getTime() + late * 60000);
      if (checkIn > now) continue;
      const out = new Date(shift.endAt.getTime() + (Math.floor(rand() * 60) - 20) * 60000);
      attendance.push({
        id: `a${attendance.length + 1}`, staffId: s.id, staffName: s.name, date: day, checkIn: checkIn.toISOString(),
        checkOut: out <= now ? out.toISOString() : null, source: 'biometric', outSource: out <= now ? 'biometric' : null,
        remarks: '', reason: '', createdByName: 'Device',
      });
    }
  }

  const expenses: Expense[] = ([['Rent', 'Shop rent', 350000, 25], ['Electricity', 'Monthly bill', 28000, 12], ['Products', 'Gels and shampoo', 64500, 8], ['Maintenance', 'Chair repair', 15000, 3]] as const)
    .map(([category, description, amount, ago], i) => ({ id: `e${i + 1}`, category, description, amount, date: addDays(today, -ago), voided: false, createdByName: 'Super Admin' }));
  const products: Product[] = ([['Shampoo', 'Hair products', 'bottle', 12, 5], ['Styling gel', 'Gels', 'jar', 3, 5], ['Face mask', 'Facial products', 'pack', 20, 8]] as const)
    .map(([name, category, unit, stock, lowStockAt], i) => ({ id: `p${i + 1}`, name, category, unit, stock, lowStockAt, active: true }));

  return {
    version: DEMO_VERSION, settings, users, roles, staff, services, deals, rules, customers, transactions, attendance, expenses, products,
    devices: [{ id: 'dev1', name: 'Front door (simulator)', type: 'simulator', serialNumber: 'SIM-001', active: true, lastSeenAt: stamp }],
    mappings: staff.map((s, i) => ({ id: `m${i + 1}`, deviceId: 'dev1', deviceUserId: String(i + 1), staffId: s.id })),
    notifications: [], documents: {}, audit: [], seq, sessionUserId: null,
  };
}
