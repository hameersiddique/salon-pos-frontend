// Shapes shared by the frontend, demo mode and the backend API.

export type Service = {
  id: string; name: string; description: string; price: number; durationMin: number | null;
  active: boolean; createdAt: string; updatedAt: string;
};

export type DealDiscountType = 'none' | 'fixed' | 'percent' | 'price';

export type Deal = {
  id: string; name: string; description: string;
  items: { serviceId: string; quantity: number }[];
  discountType: DealDiscountType;
  discountValue: number; // millis for fixed/price, basis points for percent
  promoPrice: number | null; promoStart: string | null; promoEnd: string | null;
  startDate: string | null; endDate: string | null;
  maxTotalUses: number | null; maxUsesPerCustomer: number | null;
  active: boolean;
};

export type RuleCondition =
  | 'every' | 'first_visit' | 'min_visits' | 'every_nth_visit' | 'min_spend' | 'selected_customers';

export type DiscountRule = {
  id: string; name: string; type: 'fixed' | 'percent'; value: number;
  condition: RuleCondition;
  threshold: number; // visits for visit rules, millis for min_spend
  customerIds: string[];
  /** Filled in by the API so the screen can name them without loading every customer. */
  selectedCustomers?: { id: string; name: string; phone: string }[];
  minAmount: number; maxDiscount: number | null;
  startDate: string | null; endDate: string | null;
  priority: number; active: boolean;
};

export type Customer = {
  id: string; name: string; phone: string; status: 'active' | 'inactive' | 'blocked';
  totalVisits: number; totalSpent: number; lastVisitAt: string | null; createdAt: string; notes: string;
};

export type CartItem = { type: 'service' | 'deal'; id: string; quantity: number };

export type ManualDiscount = { type: 'fixed' | 'percent'; value: number; reason: string } | null;

export type QuoteLine = {
  type: 'service' | 'deal'; refId: string; name: string; quantity: number;
  unitPrice: number; original: number; dealDiscount: number; net: number;
  components: { serviceId: string; name: string; quantity: number; unitPrice: number }[];
};

export type Quote = {
  lines: QuoteLine[];
  subtotal: number; dealDiscount: number; customerDiscount: number; manualDiscount: number;
  customerRuleId: string | null; customerRuleName: string | null;
  discountOrder: 'after_deal' | 'before_deal';
  tax: number; taxRate: number; taxInclusive: boolean; total: number;
};

export type TransactionStatus = 'completed' | 'partially_refunded' | 'refunded' | 'cancelled';

export type Refund = { id: string; amount: number; reason: string; byName: string; createdAt: string };

export type Transaction = Quote & {
  id: string; number: string; receiptNo: string; createdAt: string;
  customerId: string; customerName: string; customerPhone: string;
  staffUserId: string; staffName: string;
  paymentMethod: string; paymentStatus: 'paid' | 'refunded' | 'partially_refunded' | 'voided';
  amountReceived: number; change: number; reference: string;
  status: TransactionStatus; refunded: number; refunds: Refund[];
  manualReason: string; cancelReason: string; printCount: number;
};

export type Staff = {
  id: string; name: string; phone: string; email: string; address: string; photo: string;
  designation: string; joiningDate: string; salary: number | null;
  status: 'active' | 'inactive' | 'suspended' | 'terminated';
  shiftStart: string | null; shiftEnd: string | null;
  userId: string | null; portalEnabled: boolean;
  roleIds: string[]; grants: string[]; denies: string[];
  createdAt: string;
};

export type Role = { id: string; name: string; description: string; permissions: string[] };

export type AttendanceRecord = {
  id: string; staffId: string; staffName: string; date: string; // salon-local YYYY-MM-DD
  checkIn: string; checkOut: string | null;
  source: 'biometric' | 'manual' | 'self';
  outSource: 'biometric' | 'manual' | 'self' | null;
  remarks: string; reason: string; createdByName: string;
};

export type Expense = {
  id: string; date: string; category: string; description: string; amount: number;
  voided: boolean; createdByName: string;
};

export type Product = {
  id: string; name: string; category: string; unit: string; stock: number; lowStockAt: number; active: boolean;
};

export type Device = {
  id: string; name: string; type: 'generic' | 'zkteco' | 'simulator'; serialNumber: string;
  active: boolean; lastSeenAt: string | null; online: boolean; mappingCount: number;
};

export type Notification = {
  id: string; type: string; title: string; body: string; createdAt: string; read: boolean;
};

export type AuditLog = {
  id: string; createdAt: string; userName: string; action: string; module: string;
  recordId: string; before: unknown; after: unknown; ip: string;
};

export type SessionUser = {
  id: string; name: string; email: string; isSuperAdmin: boolean;
  permissions: string[]; staffId: string | null;
};

export type PaymentMethod = { code: string; name: string; active: boolean };

export type Settings = {
  salonName: string; logo: string; address: string; phone: string; email: string;
  currency: string; precision: number; countryCode: string; timezone: string;
  taxRate: number; taxInclusive: boolean; taxLabel: string;
  receiptWidth: 58 | 80; receiptFooter: string;
  receiptShowPhone: boolean; receiptShowStaff: boolean;
  workingDays: number[]; // 0 = Sunday
  workStart: string; workEnd: string;
  graceMinutes: number; earlyGraceMinutes: number;
  duplicateScanMinutes: number; maxShiftHours: number; allowMultipleShifts: boolean;
  customerDiscountOrder: 'after_deal' | 'before_deal';
  paymentMethods: PaymentMethod[];
  expenseCategories: string[];
};
