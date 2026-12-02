const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-weekly-report-secret',
}

type ShiftLog = { coach_id: string; shift_date: string; mountain: string; shift_label: string; started_at: string; ended_at: string }
type Coach = { id: string; full_name: string; email: string }

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] || character)
}

function previousWeek() {
  const now = new Date()
  const thisMonday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const day = thisMonday.getUTCDay()
  thisMonday.setUTCDate(thisMonday.getUTCDate() - ((day + 6) % 7))
  const monday = new Date(thisMonday)
  monday.setUTCDate(monday.getUTCDate() - 7)
  const sunday = new Date(monday)
  sunday.setUTCDate(sunday.getUTCDate() + 6)
  return { start: monday.toISOString().slice(0, 10), end: sunday.toISOString().slice(0, 10) }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  const secret = Deno.env.get('WEEKLY_REPORT_SECRET')
  if (!secret || req.headers.get('x-weekly-report-secret') !== secret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const resendApiKey = Deno.env.get('RESEND_API_KEY')
  if (!supabaseUrl || !serviceRoleKey || !resendApiKey) {
    return new Response(JSON.stringify({ error: 'Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or RESEND_API_KEY' }), { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
  }

  try {
    const { start, end } = previousWeek()
    const headers = { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` }
    const query = new URLSearchParams({ select: 'coach_id,shift_date,mountain,shift_label,started_at,ended_at', and: `(shift_date.gte.${start},shift_date.lte.${end})`, ended_at: 'not.is.null', order: 'shift_date.asc' })
    const logsResponse = await fetch(`${supabaseUrl}/rest/v1/coach_shift_logs?${query}`, { headers })
    if (!logsResponse.ok) throw new Error(`Could not load tracked hours (${logsResponse.status})`)
    const logs = await logsResponse.json() as ShiftLog[]

    const coachesResponse = await fetch(`${supabaseUrl}/rest/v1/coaches?select=id,full_name,email`, { headers })
    if (!coachesResponse.ok) throw new Error(`Could not load coach accounts (${coachesResponse.status})`)
    const coaches = await coachesResponse.json() as Coach[]
    const reportRows = []

    for (const coach of coaches) {
      if (!coach.email) continue
      const coachLogs = logs.filter((log) => log.coach_id === coach.id && log.started_at && log.ended_at)
      const total = coachLogs.reduce((hours, log) => hours + (new Date(log.ended_at).getTime() - new Date(log.started_at).getTime()) / 3600000, 0)
      const bodyRows = coachLogs.map((log) => {
        const hours = (new Date(log.ended_at).getTime() - new Date(log.started_at).getTime()) / 3600000
        return `<tr><td>${escapeHtml(log.shift_date)}</td><td>${escapeHtml(log.mountain)}</td><td>${escapeHtml(log.shift_label)}</td><td>${hours.toFixed(2)}</td></tr>`
      })
      const safeName = escapeHtml(coach.full_name)
      const rows = bodyRows.length ? bodyRows.join('') : '<tr><td colspan="4">No completed shifts were recorded.</td></tr>'
      const html = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto"><h2>Weekly hours report</h2><p>Hi ${safeName}, here are your tracked shift hours for ${start} to ${end}.</p><p style="font-size:24px;font-weight:bold">${total.toFixed(2)} hours</p><table style="border-collapse:collapse;width:100%"><thead><tr><th align="left">Date</th><th align="left">Mountain</th><th align="left">Shift</th><th align="left">Hours</th></tr></thead><tbody>${rows}</tbody></table><p>Hours are calculated from your recorded shift start and end times.</p></div>`
      const emailResponse = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'Freestyle Vancouver <info@vancouverfreestyle.com>', to: [coach.email], subject: `Weekly hours report · ${start}–${end}`, html }),
      })
      if (!emailResponse.ok) reportRows.push({ coachId: coach.id, success: false, error: await emailResponse.text() })
      else reportRows.push({ coachId: coach.id, success: true })
    }

    return new Response(JSON.stringify({ week: { start, end }, reports: reportRows }), { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Report failed' }), { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
  }
})
