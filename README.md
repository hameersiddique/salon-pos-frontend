# Salon frontend (Next.js)

The web app for the salon management system: billing counter, customers, staff, attendance, dashboard,
reports and settings. The API and database are in the backend project; its README describes the whole
system and the settings to use for a salon in Pakistan.

## What the app covers

A management system for a men's salon: one owner (the Super Admin) runs the business, and staff see only
what their permissions allow.

- **Customers**: found by contact number at the counter, registered on the spot if new, with full visit
  and spending history. One number is one customer.
- **Services and deals**: services with prices, and deals that bundle services with a fixed, percentage or
  custom price, optional promotions, dates and usage limits.
- **Discounts**: deal discounts and registered-customer discounts are separate systems. Customer rules
  (first visit, every visit, after N visits, spending, selected customers) are set by the owner. Manual
  discounts need permission and a reason. The server always works out the bill.
- **Billing and receipts**: every sale records who **created** it (the signed-in user) and who
  **served** the customer (picked at billing, the signed-in user by default). Receipts print on 58 mm or
  80 mm thermal paper; a discount line appears only when it saved something. Saved sales are never edited
  or deleted: refunds and cancellations are recorded alongside them.
- **Staff**: profile with **CNIC number** (required, unique) and **CNIC front and back images**, roles and
  individual permission overrides, sign-in access, and **each person's own working days and hours** (or
  the salon's hours).
- **Attendance**: fingerprint devices, self check-in and manual entries. Late arrivals, early departures,
  overtime and attendance % are measured against each person's own schedule; hours on a day off count as
  overtime. Attendance is recorded in the background whichever screen is open.
- **Dashboard and reports**: revenue, discounts, services, deals, payment methods, customers, staff and
  attendance, filtered by date, staff (served by or created by), service, deal, method and status. Export
  to Excel, CSV and PDF.
- **Multiple branches**: add branches (name, address, phone, hours, map link) under Branches. Customers, loyalty
  stamps, services, deals, prices and discounts are shared; sales, the cash drawer and its day-end count, expenses,
  stock, fingerprint devices and attendance are kept per branch. Staff are assigned to one or more branches and see
  only those; "Work in and see every branch" (and the super admin) see them all, with an "All branches" view for totals. The
  branch is chosen at the top of the screen; receipts show that branch's address and phone. Reports follow the
  chosen branch, and "Revenue by branch" compares them. A closed branch keeps its history but takes no new sales.
- **Loyalty stamps**: one stamp per visit (all services, or only the ones chosen); with a full card one chosen
  service is free, shown as its own "Loyalty reward" line. Stamps are kept with the phone number, shown on printed and
  WhatsApp receipts and on the salon website. Cancelling a sale gives back or takes back its stamps; every change is
  kept, and stamps can be added by hand (e.g. from a paper card) with a reason.
- **Receipts on WhatsApp**: the receipt is made as a picture and sent with the free WhatsApp, no business account.
  On a computer the portal copies the picture and opens the customer's chat (WhatsApp app or web.whatsapp.com, signed
  in with the salon's number) to paste and send; on a phone or tablet it shares the picture to WhatsApp. The message
  is set in Settings, and each send is kept with the receipt. Printing still works for a thermal printer.
- **Day-end cash closing**: count the drawer (notes and coins), see what it should hold since the last closing
  (starting cash + cash sales − cash refunds and cancellations − expenses paid from the drawer), and keep the shortage
  or overage on record. Reception can count without seeing the expected amount; managers see every closing and are
  notified of differences. Only the latest closing can be voided and counted again; a super admin can correct the
  amount counted, with a reason, and every correction is kept with the old and new amounts.
- **Also**: expenses and net profit, inventory with low-stock alerts, live notifications, a protected
  audit log, and settings for everything above.

Not built yet: loyalty and memberships, partial payments, multiple branches.

## Deploy to Vercel

**Easiest, no Git needed**

1. Open https://vercel.com/drop and sign in.
2. Drag `salon-frontend` zip onto the page, pick a project name, select **Deploy**.
3. To update later, drag the new zip or folder onto the **same project** in your Vercel dashboard.

**With Git:** push this folder to a repository and import it at https://vercel.com/new.

**With the CLI:** `npx vercel --prod` from inside this folder.

## Connect to the backend

The web app always works with the backend's data; it has no offline or sample mode. It needs two settings
(see `.env.example`):

- `API_URL`: the backend address, for example `https://api.example.com` (no trailing slash)
- `PROXY_SECRET`: the same value as on the backend

On Vercel, add them under Settings, then Environment Variables, and redeploy. Until `API_URL` is set, the
sign-in page shows "The web app is not connected to the server." Sign in with the administrator account
created on the backend.

## Run on your own computer

Start the backend first (see its README), then put the two settings in `.env.local` in this folder and run:

```
npm ci
npm run dev
```

Open http://localhost:3000. Needs Node.js 20.9 or newer.

## Printing receipts

Open a receipt and select **Print receipt**. In the print window choose your thermal printer, set margins
to none, and turn off headers and footers. Pick 80 mm or 58 mm on the receipt page to match the paper.

For a PDF of a report, select **PDF / Print** and choose "Save as PDF".
