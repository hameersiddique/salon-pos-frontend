# Salon frontend (Next.js)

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

Demo mode is not secure and must not hold real customer details.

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
