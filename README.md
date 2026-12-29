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

No settings or environment variables are needed for the first deployment.

## Demo mode and live mode

| | `API_URL` not set | `API_URL` set |
|---|---|---|
| Data | Sample data, kept in one browser | Your PostgreSQL database |
| Sign in | Demo buttons on the sign-in page | Accounts created on the backend |
| Use for | Trying the screens | Running the salon |

Demo mode is not secure and must not hold real customer details or CNIC images. Its sample data uses
Kuwaiti settings and names; it is only there to try the screens.

When the backend is running, open the Vercel project, go to Settings, then Environment Variables, add
`API_URL` (your backend address, for example `https://api.example.com`) and `PROXY_SECRET` (the same value
as on the backend), and redeploy.

## Run on your own computer

```
npm ci
npm run dev
```

Needs Node.js 20.9 or newer.

## Printing receipts

Open a receipt and select **Print receipt**. In the print window choose your thermal printer, set margins
to none, and turn off headers and footers. Pick 80 mm or 58 mm on the receipt page to match the paper.

For a PDF of a report, select **PDF / Print** and choose "Save as PDF".
