import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'

interface Season {
  id: string
  name: string
  starts_on: string | null
  ends_on: string | null
  is_archived: boolean
  is_active: boolean
}

export default function SeasonManager() {
  const [seasons, setSeasons] = useState<Season[]>([])
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function loadSeasons() {
    const { data: seasonsData, error: seasonsError } = await supabase
      .from('seasons').select('*').order('created_at', { ascending: false })
    if (seasonsError) {
      setError(seasonsError.message.includes('does not exist') || seasonsError.message.includes('schema cache')
        ? 'Apply the seasons and lessons database migration before setting up a season.'
        : seasonsError.message)
      return
    }
    setSeasons(seasonsData || [])
    setError('')
  }

  useEffect(() => { void loadSeasons() }, [])

  async function createSeason(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    setError('')
    try {
      const { data: activeSeason, error: activeSeasonError } = await supabase.from('seasons').select('id').eq('is_active', true).maybeSingle()
      if (activeSeasonError) throw activeSeasonError
      if (activeSeason) throw new Error('Archive the current season before creating its replacement.')
      const { data: season, error: createError } = await supabase
        .from('seasons')
        .insert({ name: name.trim(), is_active: true, created_by: (await supabase.auth.getUser()).data.user?.id })
        .select('id')
        .single()
      if (createError) throw createError
      if (!season?.id) throw new Error('Season was created, but its identifier was not returned.')
      setName('')
      await loadSeasons()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create season')
    } finally {
      setSaving(false)
    }
  }

  async function setSeasonStatus(season: Season, action: 'archive' | 'restore' | 'activate') {
    if (action === 'archive' && !window.confirm(`Archive ${season.name}? Coaches will no longer be able to edit evaluations in this season.`)) return
    const { error: statusError } = await supabase.rpc('set_coaching_season_status', { p_season_id: season.id, p_action: action })
    if (statusError) setError(statusError.message)
    else await loadSeasons()
  }

  async function downloadSeasonEvaluations(season: Season) {
    const { data, error: downloadError } = await supabase.from('evaluations')
      .select('id, athlete_id, coach_id, skill_scores, notes, group_name, program_type, category_notes, created_at, athletes(full_name), coaches(full_name)')
      .eq('season_id', season.id).eq('is_demo', false).order('created_at')
    if (downloadError) { setError(downloadError.message); return }
    const quote = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`
    const rows = [
      ['Athlete', 'Coach', 'Date', 'Program', 'Group', 'Skill Scores', 'Category Notes', 'Notes'],
      ...(data || []).map((item: any) => [item.athletes?.full_name, item.coaches?.full_name, item.created_at, item.program_type, item.group_name, JSON.stringify(item.skill_scores || []), JSON.stringify(item.category_notes || {}), item.notes].map(quote)),
    ]
    const csv = rows.map((row) => Array.isArray(row) && typeof row[0] === 'string' && row[0].startsWith('"') ? row.join(',') : row.map(quote).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${season.name.replace(/[^a-z0-9-_]+/gi, '-')}-evaluations.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-freestyle-red">Season setup</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">Create a season</h2>
          <p className="mt-1 text-sm text-slate-500">Coaches create evaluations as needed; there is no fixed lesson count. Archive the current season before starting its replacement.</p>
        </div>
        <form onSubmit={createSeason} className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block text-sm font-medium text-slate-700">
            Season name
            <input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Winter 2026" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3.5 text-slate-900 outline-none transition focus:border-freestyle-red focus:ring-4 focus:ring-red-100" />
          </label>
          <button disabled={saving} className="min-h-11 rounded-xl bg-freestyle-red px-5 text-sm font-semibold text-white shadow-lg shadow-red-900/10 transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60">{saving ? 'Creating…' : 'Create season'}</button>
        </form>
        {error && <p role="alert" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{error}</p>}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
          <h2 className="font-bold tracking-tight text-slate-950">Season history</h2>
          <p className="mt-1 text-sm text-slate-500">Archived seasons remain available for coaches and admins to review.</p>
        </div>
        {seasons.length === 0 ? <p className="px-5 py-8 text-sm text-slate-500 sm:px-7">No seasons created yet.</p> : (
          <div className="divide-y divide-slate-100">
            {seasons.map((season) => {
              return <div key={season.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-7">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-slate-900">{season.name}</h3>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${season.is_archived ? 'bg-slate-100 text-slate-600' : season.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{season.is_archived ? 'Archived' : season.is_active ? 'Active' : 'Ready'}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">Evaluations are created by coaches as needed{season.starts_on ? ` · ${new Date(`${season.starts_on}T12:00:00`).toLocaleDateString()}` : ''}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => void downloadSeasonEvaluations(season)} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Download evaluations</button>
                  {season.is_active && <button onClick={() => void setSeasonStatus(season, 'archive')} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Archive season</button>}
                  {season.is_archived && <button onClick={() => void setSeasonStatus(season, 'restore')} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Restore</button>}
                  {!season.is_archived && !season.is_active && <button onClick={() => void setSeasonStatus(season, 'activate')} className="min-h-10 rounded-xl bg-freestyle-red px-4 text-sm font-semibold text-white">Activate</button>}
                </div>
              </div>
            })}
          </div>
        )}
      </div>
    </section>
  )
}
