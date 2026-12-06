import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return jsonResponse({ error: 'Sign in to delete your account' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return jsonResponse({ error: 'Account deletion is not configured' }, 500)

  const accessToken = authorization.slice('Bearer '.length)
  const userClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } })
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken)
  if (userError || !userData.user) return jsonResponse({ error: 'Your session is invalid. Sign in again and retry.' }, 401)

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
  const userId = userData.user.id
  const { data: coach, error: coachError } = await serviceClient
    .from('coaches')
    .select('id, is_admin')
    .eq('id', userId)
    .maybeSingle()

  if (coachError) return jsonResponse({ error: 'Could not load your coach profile' }, 500)
  if (!coach) return jsonResponse({ error: 'Coach profile not found' }, 404)

  if (coach.is_admin) {
    const { count, error: adminsError } = await serviceClient
      .from('coaches')
      .select('id', { count: 'exact', head: true })
      .eq('is_admin', true)
      .eq('is_archived', false)
      .neq('id', userId)
    if (adminsError) return jsonResponse({ error: 'Could not verify administrator coverage' }, 500)
    if (!count) return jsonResponse({ error: 'Assign another active administrator before deleting this account.' }, 409)
  }

  // Archive first so an unsuccessful Auth deletion cannot leave a usable session.
  const { error: archiveError } = await serviceClient
    .from('coaches')
    .update({ is_archived: true, archived_at: new Date().toISOString() })
    .eq('id', userId)
  if (archiveError) return jsonResponse({ error: 'Could not disable your coach profile' }, 500)

  const { error: deleteError } = await serviceClient.auth.admin.deleteUser(userId)
  if (deleteError) {
    await serviceClient.from('coaches').update({ is_archived: false, archived_at: null }).eq('id', userId)
    return jsonResponse({ error: 'Could not remove sign-in access. Your account was not deleted.' }, 500)
  }

  const { error: anonymizeError } = await serviceClient
    .from('coaches')
    .update({ full_name: 'Former Coach', email: `deleted+${userId}@account.invalid`, is_admin: false })
    .eq('id', userId)
  if (anonymizeError) console.error('Account was deleted, but the coach profile could not be anonymized:', anonymizeError)

  return jsonResponse({ success: true })
})
