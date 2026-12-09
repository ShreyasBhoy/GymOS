# Architecture

Shared database, `gym_id` on every row, RLS as the lock. Tenant comes from the login (`gym_users`), never from the browser.
Browser has SELECT-only on memberships, payments, attendance; writes go through SECURITY DEFINER functions (all-or-nothing). Views use `security_invoker`.
Tables (13): gyms, profiles, gym_users, gym_settings, website_content, members, membership_plans, memberships, payments, attendance, enquiries, audit_logs, gym_counters.
Membership status is computed in a view (active / expiring_soon / grace / expired / upcoming / none). End date = start + duration − 1 day.
Public site: `/g/:slug` via anon RPC `get_public_site` (plans read live from DB). Enquiries via `submit_enquiry` (honeypot + DB rate limit).
Known gap: CAPTCHA/Turnstile on the enquiry form is deferred to hardening.
Migrations: 1 schema · 2 functions/views · 3 RLS/grants · 4 storage · 5 list views.
