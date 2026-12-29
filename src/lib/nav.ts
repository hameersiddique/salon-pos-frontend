import {
  BarChart3, Boxes, ClipboardList, Fingerprint, LayoutDashboard, Percent, ReceiptText, Scissors, Settings,
  ShieldCheck, UserCog, Users, Wallet, CalendarClock, Banknote, Stamp, Store,
} from 'lucide-react';

/** Menu entries. A person sees an entry when they hold any one of its permissions. */
export const NAV = [
  { href: '/billing', label: 'New sale', icon: Scissors, any: ['transactions.create'] },
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, any: ['dashboard.view'] },
  { href: '/transactions', label: 'Transactions', icon: ReceiptText, any: ['transactions.view'] },
  { href: '/customers', label: 'Customers', icon: Users, any: ['customers.view'] },
  { href: '/services', label: 'Services and deals', icon: ClipboardList, any: ['catalog.view'] },
  { href: '/discounts', label: 'Customer discounts', icon: Percent, any: ['discounts.manage'] },
  { href: '/loyalty', label: 'Loyalty stamps', icon: Stamp, any: ['loyalty.manage'] },
  { href: '/staff', label: 'Staff and roles', icon: UserCog, any: ['staff.view', 'roles.manage'] },
  { href: '/attendance', label: 'Attendance', icon: CalendarClock, any: ['attendance.view', 'attendance.view_own', 'attendance.manage', 'attendance.self'] },
  { href: '/devices', label: 'Fingerprint devices', icon: Fingerprint, any: ['devices.manage'] },
  { href: '/reports', label: 'Reports', icon: BarChart3, any: ['reports.view'] },
  { href: '/cash', label: 'Cash drawer', icon: Banknote, any: ['cash.close', 'cash.view'] },
  { href: '/expenses', label: 'Expenses', icon: Wallet, any: ['expenses.view'] },
  { href: '/inventory', label: 'Inventory', icon: Boxes, any: ['inventory.view'] },
  { href: '/branches', label: 'Branches', icon: Store, any: ['branches.manage'] },
  { href: '/settings', label: 'Settings', icon: Settings, any: ['settings.manage'] },
  { href: '/audit', label: 'Audit log', icon: ShieldCheck, any: ['audit.view'] },
];
