# ETHAN INVOICE

**BILL. TRACK. GET PAID.**

A responsive invoicing workspace built for Vercel + Neon PostgreSQL.

## Included features

- Shared-key protected workspace (no user accounts or email registration)
- Dashboard with invoiced, received, outstanding and invoice-count summaries
- Customer directory
- Invoice creation with multiple line items, dates, discounts and tax
- Invoice status: unpaid, partial, paid and overdue
- Payment recording and payment history
- Invoice print / browser PDF export
- CSV-ready database and serverless API foundation
- Responsive desktop and mobile layout
- PWA manifest and service worker

## Stack

- Vite frontend
- Vercel serverless Node.js API
- Neon PostgreSQL
- `pg` database driver

## Deploy to Vercel

1. Create a Neon database named `ethan_invoice`.
2. In Neon SQL Editor, run `migrations/001_init.sql`.
3. Upload this project to a GitHub repository.
4. Import the repository into Vercel. Set the project root to the project folder (if it is inside a monorepo, set Root Directory to `ethan-invoice`).
5. Add these environment variables in Vercel (Production, Preview and Development as needed):
   - `DATABASE_URL` — Neon pooled connection string with SSL.
   - `INVOICE_ACCESS_KEY` — a long, random secret used by the workspace.
   - `DEFAULT_CURRENCY` — optional; defaults to `NGN`.
6. Deploy. Add `invoice.ethandigitals.org` under Vercel Project → Settings → Domains.
7. Configure the DNS record Vercel displays for the domain.

## Security notes

- The Neon connection string and shared key are server-only environment variables.
- The browser sends the shared key as a bearer token; it is held in session storage and cleared when the workspace is locked or the browser session ends.
- Anyone who has the shared key can access and manage the workspace. Share it only with trusted staff and rotate it if it is exposed.
- Do not add `DATABASE_URL` or the actual access key to frontend code or commit them to Git.
- The API health endpoint is `/api/invoices?health=1` and does not expose database details.

## Local development

```bash
npm install
cp .env.example .env
npm run dev
```

Vite local development requires the Vercel API runtime for `/api` routes. For local API testing, run with Vercel CLI (`vercel dev`) after linking the project and adding environment variables.

## Database changes

Add new numbered SQL files under `migrations/` and apply them to a Neon branch before production.
