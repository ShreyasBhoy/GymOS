#!/usr/bin/env node
// Create a new gym + its owner login. Run on YOUR computer only (needs the service key).
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/onboard-gym.mjs \
//     --name "Iron Temple" --slug iron-temple --owner-email owner@example.com --owner-name "Ravi Kumar" [--timezone Asia/Kolkata]
// The owner gets an email invite to set a password. NEVER put the service key in the website.
import { createClient } from '@supabase/supabase-js'

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1]]] : a), []))
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL } = process.env
const need = ['name', 'slug', 'owner-email', 'owner-name']
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || need.some((k) => !args[k])) {
  console.error('Missing input. Needs env SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and args: ' + need.map((k) => '--' + k).join(' '))
  process.exit(1)
}
if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(args.slug)) { console.error('Slug: 3-40 chars, lowercase letters, numbers, dashes.'); process.exit(1) }

const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const email = args['owner-email'].trim().toLowerCase()
const { data: inv, error: e1 } = await sb.auth.admin.inviteUserByEmail(email, {
  data: { full_name: args['owner-name'] },
  redirectTo: SITE_URL ? `${SITE_URL.replace(/\/$/, '')}/accept-invite` : undefined,
})
if (e1) { console.error('Could not create owner login:', e1.message); process.exit(1) }

const { data, error: e2 } = await sb.rpc('admin_create_gym', {
  p_name: args.name, p_slug: args.slug, p_owner_user_id: inv.user.id,
  p_owner_name: args['owner-name'], p_owner_email: email, p_timezone: args.timezone || 'Asia/Kolkata',
})
if (e2) { await sb.auth.admin.deleteUser(inv.user.id); console.error('Could not create gym:', e2.message); process.exit(1) }
console.log('Gym created:', data, '\nInvite email sent to', email, '\nWebsite: /g/' + args.slug)
