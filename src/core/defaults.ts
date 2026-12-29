import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  salonName: 'My Salon', logo: '', address: 'Kuwait', phone: '', email: '',
  currency: 'KWD', precision: 3, countryCode: '965', timezone: 'Asia/Kuwait',
  taxRate: 0, taxInclusive: false, taxLabel: 'Tax',
  receiptWidth: 80, receiptFooter: 'Thank you for your visit!', receiptShowPhone: true, receiptShowStaff: true,
  workingDays: [0, 1, 2, 3, 4, 6], workStart: '10:00', workEnd: '22:00',
  graceMinutes: 10, earlyGraceMinutes: 10, duplicateScanMinutes: 2, maxShiftHours: 16, allowMultipleShifts: true,
  customerDiscountOrder: 'after_deal',
  paymentMethods: [
    { code: 'cash', name: 'Cash', active: true },
    { code: 'card', name: 'Card (KNET / Visa)', active: true },
    { code: 'online', name: 'Online payment', active: true },
  ],
  expenseCategories: ['Rent', 'Electricity', 'Water', 'Salaries', 'Products', 'Maintenance', 'Miscellaneous'],
};
