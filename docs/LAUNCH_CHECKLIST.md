# Commercial launch checklist
- [ ] Supabase Pro plan, daily backups verified by a test restore
- [ ] Sign-ups disabled; Site URL / redirect URLs set; custom SMTP (Resend/SES) for reliable invite emails
- [ ] Privacy policy + terms reviewed by a lawyer (DPDP Act 2023); consent version recorded
- [ ] Accountant confirmed GST rate, receipt format, service code
- [ ] Run the DB tests against a staging project; try two test gyms and confirm they cannot see each other
- [ ] Add Cloudflare Turnstile to the enquiry form
- [ ] Error monitoring (Sentry) and uptime check
- [ ] Support contact + data export process documented for customers
- [ ] Domain + HTTPS on Vercel
