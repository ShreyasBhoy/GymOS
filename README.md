# GymOS (V1)

Multi-tenant gym management: public website per gym, members, memberships, payments (with refunds, receipts, GST split), attendance, enquiries, reports, audit log.

**Stack:** React + Vite + Tailwind · Supabase (Postgres, Auth, Storage, Edge Functions) · Vercel.

## 1. Set up Supabase (once)
1. Create a project at supabase.com. **Use the Pro plan before real customers** (daily backups, no pausing).
2. SQL Editor → run the files in `supabase/migrations/` **in order** (1 → 5). Each must succeed before the next.
3. Authentication → URL Configuration: set *Site URL* to your Vercel URL and add `https://YOUR-URL/**` to Redirect URLs.
4. Authentication → Providers: keep Email on. Turn **off** "Allow new users to sign up" (gyms are created by you, staff are invited).
5. Authentication → Multi-factor: enable TOTP.
6. Deploy the invite function (needs Supabase CLI):
   ```
   supabase link --project-ref YOUR_REF
   supabase secrets set SITE_URL=https://YOUR-URL
   supabase functions deploy invite-staff
   ```

## 2. Run the website
```
cp .env.example .env     # fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (anon key only!)
npm install
npm run dev
```
Deploy: import the repo in Vercel, add the same two env vars, deploy. `vercel.json` handles page refreshes.

## 3. Create a gym (you, as the seller)
```
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SITE_URL=https://YOUR-URL \
node scripts/onboard-gym.mjs --name "Iron Temple" --slug iron-temple --owner-email o@x.com --owner-name "Ravi"
```
The owner receives an email to set a password. Their site is at `/g/iron-temple`. **Never put the service-role key in the website or in any `VITE_` variable.**

## 4. Tests
- `npx vitest run` — money, dates, validation.
- `bash supabase/tests/run-local.sh` — database tests on local PostgreSQL 16 (cross-gym isolation, roles, payments, concurrency).

## Rules for future changes
- Every new table: `enable row level security`, revoke default privileges, add `gym_id`, add policies, add an isolation test.
- Money is integer paise. Payments are append-only; fix mistakes with refund/reversal entries, never edits.

## Docs
`docs/PERMISSIONS.md` · `docs/PAYMENTS.md` · `docs/ARCHITECTURE.md` · `docs/LAUNCH_CHECKLIST.md`
