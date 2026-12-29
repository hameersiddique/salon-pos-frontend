// Shapes shared by the frontend and the backend API.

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
  /** Loyalty stamps collected and not yet used. */
  stamps: number;
};

/** The salon's stamp card: collect stamps on visits, then one reward service is free. */
export type LoyaltyProgram = {
  enabled: boolean;
  /** Stamps needed for the reward, e.g. 9: the 10th visit is free. */
  stampsRequired: number;
  /** The service given free. */
  rewardServiceId: string | null;
  /** A bill earns one stamp when it includes any of these services (in a deal too). Empty: any service. */
  qualifyingServiceIds: string[];
};

export type StampEntry = {
  id: string; change: number; kind: 'earn' | 'redeem' | 'reverse' | 'adjust'; reason: string;
  receiptNo: string | null; byName: string; createdAt: string;
};

export type CartItem = { type: 'service' | 'deal'; id: string; quantity: number };

export type ManualDiscount = { type: 'fixed' | 'percent'; value: number; reason: string } | null;

export type QuoteLine = {
  type: 'service' | 'deal'; refId: string; name: string; quantity: number;
  unitPrice: number; original: number; dealDiscount: number;
  /** The free reward service, when the customer used their stamps. */
  loyaltyDiscount: number;
  net: number;
  components: { serviceId: string; name: string; quantity: number; unitPrice: number }[];
};

export type Quote = {
  lines: QuoteLine[];
  subtotal: number; dealDiscount: number; loyaltyDiscount: number; customerDiscount: number; manualDiscount: number;
  /** The service given free with stamps, if any. */
  loyaltyRewardName: string | null;
  customerRuleId: string | null; customerRuleName: string | null;
  discountOrder: 'after_deal' | 'before_deal';
  tax: number; taxRate: number; taxInclusive: boolean; total: number;
};

export type TransactionStatus = 'completed' | 'partially_refunded' | 'refunded' | 'cancelled';

export type Refund = { id: string; amount: number; reason: string; byName: string; createdAt: string };

export type Transaction = Quote & {
  id: string; number: string; receiptNo: string; createdAt: string;
  /** Where the sale was made; the receipt shows this branch's address and phone. */
  branchId: string; branchName: string; branchAddress: string; branchPhone: string;
  customerId: string; customerName: string; customerPhone: string;
  /** Who created the sale (the signed-in user). */
  staffUserId: string; staffName: string;
  /** Who did the service; chosen at billing, the creator's own staff profile by default. */
  servedByStaffId: string | null; servedByName: string;
  paymentMethod: string; paymentStatus: 'paid' | 'refunded' | 'partially_refunded' | 'voided';
  amountReceived: number; change: number; reference: string;
  status: TransactionStatus; refunded: number; refunds: Refund[];
  manualReason: string; cancelReason: string; printCount: number;
  /** Times the receipt was sent to the customer on WhatsApp. */
  sentCount: number;
  /** The customer's stamp card right after this bill; null when the salon had no stamp card then. */
  loyalty: { stamps: number; required: number; earned: boolean; used: number } | null;
};

/** One working day of a staff member's week. An end at or before the start runs past midnight. */
export type StaffDay = { day: number; start: string; end: string }; // day: 0 = Sunday

export type StaffDocumentKind = 'cnic_front' | 'cnic_back';

export type Staff = {
  id: string; name: string; phone: string; email: string; address: string; photo: string;
  /** Pakistani national identity card number, 12345-1234567-1. */
  cnic: string;
  designation: string; joiningDate: string; salary: number | null;
  status: 'active' | 'inactive' | 'suspended' | 'terminated';
  /** Their own working days and hours; null follows the salon's working days and hours. */
  schedule: StaffDay[] | null;
  /** The branches they work at. */
  branchIds: string[];
  hasCnicFront: boolean; hasCnicBack: boolean;
  userId: string | null; portalEnabled: boolean;
  roleIds: string[]; grants: string[]; denies: string[];
  createdAt: string;
};

export type Role = { id: string; name: string; description: string; permissions: string[] };

export type AttendanceRecord = {
  id: string; staffId: string; staffName: string; date: string; // salon-local YYYY-MM-DD
  checkIn: string; checkOut: string | null;
  /** Where they checked in; null for records from before branches. */
  branchId: string | null; branchName: string | null;
  source: 'biometric' | 'manual' | 'self';
  outSource: 'biometric' | 'manual' | 'self' | null;
  remarks: string; reason: string; createdByName: string;
};

export type Expense = {
  id: string; date: string; category: string; description: string; amount: number;
  /** Paid with cash from the counter drawer, so the day-end cash count expects that much less. */
  paidFromDrawer: boolean;
  branchId: string; branchName: string;
  voided: boolean; createdByName: string;
};

/** Money in and out of the cash drawer since it was last closed. All amounts in millis. */
export type CashFigures = {
  openingFloat: number;
  cashSales: number; cashRefunds: number; cashCancelled: number; cashExpenses: number;
  expected: number;
  /** Takings by other payment methods (card, bank transfer…), after refunds and cancellations. Not in the drawer. */
  otherMethods: { method: string; name: string; amount: number }[];
  salesCount: number;
};

/** The drawer as it stands now, before closing. */
export type CashDrawer = {
  branchId: string; branchName: string;
  /** The closing this period follows; null before the first closing ever. Sent back when closing. */
  previousId: string | null;
  /** Start of the period: the last closing, or the start of today before the first one. */
  from: string;
  /** True before the first closing: the cash in the drawer at the start must be entered once. */
  needsOpeningFloat: boolean;
  /** Missing for people who may close the drawer but not see what it should hold (a blind count). */
  figures?: CashFigures;
};

export type CashClosing = CashFigures & {
  id: string; from: string; closedAt: string; branchId: string; branchName: string;
  counted: number; difference: number; takenOut: number; kept: number;
  /** Notes and coins counted, value in millis → how many. */
  denominations: Record<string, number>;
  note: string; closedByName: string;
  voided: boolean; voidReason: string; voidedByName: string;
  /** How many times a super admin corrected the count. */
  editCount: number;
  /** The corrections, oldest first; only when one closing is opened. */
  edits?: CashClosingEdit[];
};

type CashCounts = { counted: number; difference: number; takenOut: number; kept: number; note: string };
export type CashClosingEdit = { at: string; byName: string; reason: string; before: CashCounts; after: CashCounts };

export type Product = {
  id: string; name: string; category: string; unit: string; lowStockAt: number; active: boolean;
  /** In the branches being looked at (the chosen one, or all together). */
  stock: number;
  byBranch: { branchId: string; branchName: string; stock: number }[];
};

export type Device = {
  id: string; name: string; type: 'generic' | 'zkteco' | 'simulator'; serialNumber: string;
  branchId: string; branchName: string;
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
  /** The branches this person works in (all of them with "branches.all"). */
  branches: BranchSummary[];
  allBranches: boolean;
};

/** One location of the salon. Each has its own sales, cash drawer, expenses, stock, devices and attendance. */
export type Branch = {
  id: string; name: string; address: string; phone: string; email: string;
  workingDays: number[]; workStart: string; workEnd: string; mapUrl: string;
  active: boolean; position: number;
};
export type BranchSummary = Pick<Branch, 'id' | 'name' | 'active'>;

export type PaymentMethod = { code: string; name: string; active: boolean };

export type Settings = {
  salonName: string; logo: string; address: string; phone: string; email: string;
  currency: string; precision: number; countryCode: string; timezone: string;
  taxRate: number; taxInclusive: boolean; taxLabel: string;
  receiptWidth: 58 | 80; receiptFooter: string;
  receiptShowPhone: boolean; receiptShowStaff: boolean;
  /** Sent with the receipt picture on WhatsApp. {customer}, {salon}, {receipt} and {total} are filled in. */
  whatsappMessage: string;
  loyalty: LoyaltyProgram;
  workingDays: number[]; // 0 = Sunday
  workStart: string; workEnd: string;
  graceMinutes: number; earlyGraceMinutes: number;
  duplicateScanMinutes: number; maxShiftHours: number; allowMultipleShifts: boolean;
  customerDiscountOrder: 'after_deal' | 'before_deal';
  paymentMethods: PaymentMethod[];
  expenseCategories: string[];
};
