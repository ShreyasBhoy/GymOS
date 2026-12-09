
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors })
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  // 1. Read required server-side environment variables.
  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const siteUrl = Deno.env.get('SITE_URL')?.replace(/\/+$/, '')

  if (!url || !anon || !service || !siteUrl) {
    console.error('Required invitation environment variable is missing.')
    return json({ error: 'Server configuration is incomplete.' }, 500)
  }

  // 2. Authenticate the caller.
  const authHeader = req.headers.get('Authorization') || ''

  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Please sign in again.' }, 401)
  }

  const caller = createClient(url, anon, {
    global: {
      headers: { Authorization: authHeader },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const { data: u, error: uErr } = await caller.auth.getUser()

  if (uErr || !u?.user) {
    console.log('Caller authentication failed:', uErr?.message)
    return json({ error: 'Please sign in again.' }, 401)
  }

  // 3. Create the privileged server-side client.
  const admin = createClient(url, service, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  // Verify owner, active membership and active gym.
  const { data: me, error: meErr } = await admin
    .from('gym_users')
    .select('gym_id, role, active, gyms!inner(status)')
    .eq('user_id', u.user.id)
    .maybeSingle()

  if (meErr) {
    console.log('Owner verification failed:', meErr.message)
    return json({ error: 'Could not verify gym permissions.' }, 500)
  }

  if (
    !me ||
    me.role !== 'owner' ||
    !me.active ||
    me.gyms?.status !== 'active'
  ) {
    return json(
      { error: 'Only the active gym owner can invite staff.' },
      403
    )
  }

  // 4. Validate the request body.
  let body: unknown

  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    Array.isArray(body)
  ) {
    return json({ error: 'Invalid request.' }, 400)
  }

  const input = body as {
    email?: unknown
    full_name?: unknown
  }

  if (
    typeof input.email !== 'string' ||
    typeof input.full_name !== 'string'
  ) {
    return json({ error: 'Email and name are required.' }, 400)
  }

  const email = input.email.trim().toLowerCase()
  const fullName = input.full_name.trim()

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  if (!validEmail.test(email) || email.length > 254) {
    return json({ error: 'Enter a valid email.' }, 400)
  }

  if (fullName.length < 2 || fullName.length > 100) {
    return json({ error: "Enter the staff member's name." }, 400)
  }

  // 5. Check whether this email already belongs to a gym user.
  const { data: existing, error: existingError } = await admin
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle()

  if (existingError) {
    console.log('Existing account lookup failed:', existingError.message)
    return json({ error: 'Could not check the existing account.' }, 500)
  }

  if (existing) {
    const { data: gu, error: guError } = await admin
      .from('gym_users')
      .select('gym_id, active')
      .eq('user_id', existing.id)
      .maybeSingle()

    if (guError) {
      return json({ error: 'Could not check existing gym access.' }, 500)
    }

    if (gu && gu.gym_id === me.gym_id) {
      return json(
        {
          error: gu.active
            ? 'This person is already on your team.'
            : 'This person is already on your team with access removed. Use Restore in the team list.',
        },
        409
      )
    }

    if (gu) {
      return json(
        {
          error: 'This email already belongs to another gym. Use a different email.',
        },
        409
      )
    }
  }

  // 6. Create the Auth account and send the invitation email.
  const { data: inv, error: iErr } =
    await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl}/accept-invite`,
      data: { full_name: fullName },
    })

  if (iErr || !inv?.user) {
    console.log('Invitation creation failed:', iErr?.message)

    const msg = /already|registered/i.test(iErr?.message || '')
      ? 'That email already has an account. Ask them to use a different email.'
      : 'Could not send the invitation. Please try again.'

    return json({ error: msg }, 400)
  }

  // 7. Create the staff profile.
  const uid = inv.user.id

  const { error: profileError } = await admin
    .from('profiles')
    .upsert({
      id: uid,
      full_name: fullName,
      email,
    })

  if (profileError) {
    await admin.auth.admin.deleteUser(uid)
    console.log('Profile creation failed:', profileError.message)

    return json({ error: 'Could not create the staff profile.' }, 500)
  }

  // 8. Give the new account staff access to this gym.
  const { error: gErr } = await admin
    .from('gym_users')
    .insert({
      gym_id: me.gym_id,
      user_id: uid,
      role: 'staff',
      active: true,
    })

  if (gErr) {
    await admin.auth.admin.deleteUser(uid)
    console.log('Staff access creation failed:', gErr.message)

    return json(
      { error: 'Could not add the staff member. Please try again.' },
      500
    )
  }

  return json({
    ok: true,
    message: `Invitation sent to ${email}`,
  })
})
