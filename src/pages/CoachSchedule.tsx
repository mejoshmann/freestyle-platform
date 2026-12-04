import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { sampleSchedules } from '../data/sampleSchedules'
import type { Assignment, DaySchedule } from '../types/schedule'

type ViewMode = 'week' | 'month'
type CoachShift = { schedule: DaySchedule; assignments: Assignment[]; isLead: boolean }
type ShiftLog = { id: string; shift_date: string; mountain: string; shift_label: string; scheduled_start: string; scheduled_end: string; started_at: string | null; ended_at: string | null; offered_at: string | null }
type ShiftOffer = { id: string; coach_id: string; coach_name: string; coach_email: string; shift_date: string; mountain: string; shift_label: string; scheduled_start: string; scheduled_end: string }

function startOfWeek(date: Date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const offset = (result.getDay() + 6) % 7
  result.setDate(result.getDate() - offset)
  return result
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function monthGridStart(date: Date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1)
  const start = new Date(first)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  return start
}

function sameCoach(rosterName: string, fullName: string) {
  const roster = rosterName.trim().toLocaleLowerCase().split(/\s+/)
  const profile = fullName.trim().toLocaleLowerCase().split(/\s+/)
  if (roster.length === 1) return roster[0] === profile[0]
  if (roster[0] !== profile[0]) return false
  const rosterInitial = roster[1].replace(/[^a-z]/g, '').charAt(0)
  const profileInitial = (profile.at(-1) || '').charAt(0)
  return Boolean(rosterInitial && rosterInitial === profileInitial)
}

function formatRange(start: Date, end: Date, mode: ViewMode) {
  const format = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-CA', options).format(date)
  if (mode === 'month') return format(start, { month: 'long', year: 'numeric' })
  if (start.getMonth() === end.getMonth()) return `${format(start, { month: 'short', day: 'numeric' })} – ${format(end, { day: 'numeric', year: 'numeric' })}`
  return `${format(start, { month: 'short', day: 'numeric' })} – ${format(end, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

function CoachShiftCard({ shift, date, log, offered, busy, canTrack, onAction }: { shift: CoachShift; date: Date; log?: ShiftLog; offered: boolean; busy: boolean; canTrack: boolean; onAction: (action: 'start' | 'finish' | 'offer' | 'unoffer') => void }) {
  const color = shift.schedule.mountain === 'Cypress Mountain' ? 'border-l-sky-500' : 'border-l-emerald-500'
  return (
    <article className={`rounded-xl border border-slate-200 border-l-4 ${color} bg-white p-4 shadow-sm`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{shift.schedule.mountain}</h3>
          <p className="mt-1 text-xs font-medium text-slate-500">{shift.schedule.time}</p>
        </div>
        {shift.isLead && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-700">Lead coach</span>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {shift.assignments.map((assignment, index) => <span key={`${assignment.coach}-${index}`} className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
          {assignment.position !== undefined ? `#${assignment.position} · ` : ''}{assignment.kind || 'Coach'}
        </span>)}
        {shift.isLead && shift.assignments.length === 0 && <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700">Shift lead</span>}
      </div>
      <p className="mt-3 text-[11px] text-slate-500">{date.toLocaleDateString()} · {log?.started_at ? `Started ${new Date(log.started_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Not started'}{log?.ended_at ? ` · Finished ${new Date(log.ended_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}{offered ? ' · Offered for coverage' : ''}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!log?.started_at && <button disabled={!canTrack || busy || date.toDateString() !== new Date().toDateString()} onClick={() => onAction('start')} title={!canTrack ? 'Match your profile name to a roster coach first' : date.toDateString() !== new Date().toDateString() ? 'You can clock in on the shift date' : undefined} className="rounded-lg bg-freestyle-red px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Start shift</button>}
        {log?.started_at && !log.ended_at && <button disabled={!canTrack || busy} onClick={() => onAction('finish')} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">End shift</button>}
        {!log?.started_at && !log?.ended_at && <button disabled={!canTrack || busy} onClick={() => onAction(offered ? 'unoffer' : 'offer')} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">{offered ? 'Withdraw offer' : 'Offer up shift'}</button>}
      </div>
    </article>
  )
}

export default function CoachSchedule() {
  const { coach } = useAuth()
  const [mode, setMode] = useState<ViewMode>('week')
  const [anchor, setAnchor] = useState(() => new Date())
  const [schedules, setSchedules] = useState<DaySchedule[]>(sampleSchedules)
  const [shiftLogs, setShiftLogs] = useState<ShiftLog[]>([])
  const [shiftOffers, setShiftOffers] = useState<ShiftOffer[]>([])
  const [scheduleIsPublished, setScheduleIsPublished] = useState(false)
  const [actionError, setActionError] = useState('')
  const [savingKey, setSavingKey] = useState('')

  useEffect(() => {
    let active = true
    async function loadPublishedSchedule() {
      const { data } = await supabase.from('published_coach_schedules').select('schedules').eq('id', true).maybeSingle()
      if (!active || !data?.schedules) return
      setSchedules(data.schedules as DaySchedule[])
      setScheduleIsPublished(true)
    }
    void loadPublishedSchedule()
    return () => { active = false }
  }, [])

  const fullName = coach?.full_name || ''
  const coachScheduleDays = useMemo(() => schedules.map((schedule) => ({
    schedule,
    assignments: schedule.groups.flatMap((group) => group.assignments.filter((assignment) => sameCoach(assignment.coach, fullName))),
    isLead: sameCoach(schedule.lead, fullName),
  })).filter((item) => item.assignments.length > 0 || item.isLead), [fullName, schedules])
  // Keep the coach view useful for test accounts that have no corresponding name
  // in the sample roster. Coaches with a match still see only their own shifts.
  const isShowingTeamPreview = coachScheduleDays.length === 0
  const matchingScheduleDays = isShowingTeamPreview
    ? schedules.map((schedule) => ({ schedule, assignments: schedule.groups.flatMap((group) => group.assignments), isLead: false }))
    : coachScheduleDays

  const range = useMemo(() => {
    if (mode === 'week') {
      const start = startOfWeek(anchor)
      const end = new Date(start)
      end.setDate(end.getDate() + 6)
      return { start, end }
    }
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
    const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
    return { start, end }
  }, [anchor, mode])

  useEffect(() => {
    if (!coach) return
    const coachId = coach.id
    let active = true
    async function loadShiftLogs() {
      const [{ data, error }, { data: offers }] = await Promise.all([
        supabase.from('coach_shift_logs').select('*').eq('coach_id', coachId),
        supabase.from('coach_shift_offers').select('*').gte('shift_date', dateKey(range.start)).lte('shift_date', dateKey(range.end)),
      ])
      if (!active) return
      if (error) setShiftLogs([])
      else setShiftLogs((data || []) as ShiftLog[])
      setShiftOffers((offers || []) as ShiftOffer[])
    }
    void loadShiftLogs()
    return () => { active = false }
  }, [coach, range])

  const logFor = (date: Date, schedule: DaySchedule) => shiftLogs.find((log) => log.shift_date === dateKey(date) && log.mountain === schedule.mountain && log.shift_label === schedule.time)
  async function saveShiftAction(date: Date, schedule: DaySchedule, action: 'start' | 'finish' | 'offer' | 'unoffer') {
    if (!coach) return
    const key = `${dateKey(date)}|${schedule.mountain}|${schedule.time}`
    const current = logFor(date, schedule)
    setSavingKey(key)
    setActionError('')
    const now = new Date().toISOString()
    if (action === 'offer' || action === 'unoffer') {
      const offer = shiftOffers.find((item) => item.coach_id === coach.id && item.shift_date === key.split('|')[0] && item.mountain === schedule.mountain && item.shift_label === schedule.time)
      const result = action === 'offer'
        ? await supabase.from('coach_shift_offers').upsert({ coach_id: coach.id, coach_name: coach.full_name, coach_email: coach.email, shift_date: key.split('|')[0], mountain: schedule.mountain, shift_label: schedule.time, scheduled_start: schedule.time.split(/[–-]/)[0].trim(), scheduled_end: schedule.time.split(/[–-]/)[1]?.trim() || schedule.time }, { onConflict: 'coach_id,shift_date,mountain,shift_label' }).select('*').single()
        : offer ? await supabase.from('coach_shift_offers').delete().eq('id', offer.id) : { error: null, data: null }
      if (result.error) setActionError('That shift could not be updated. Please try again or contact an administrator.')
      else if (action === 'offer' && result.data) setShiftOffers((items) => [...items.filter((item) => item.id !== (result.data as ShiftOffer).id), result.data as ShiftOffer])
      else if (offer) setShiftOffers((items) => items.filter((item) => item.id !== offer.id))
      setSavingKey('')
      return
    }
    const payload = {
      coach_id: coach.id,
      shift_date: key.split('|')[0],
      mountain: schedule.mountain,
      shift_label: schedule.time,
      scheduled_start: schedule.time.split(/[–-]/)[0].trim(),
      scheduled_end: schedule.time.split(/[–-]/)[1]?.trim() || schedule.time,
      started_at: action === 'start' ? now : current?.started_at || null,
      ended_at: action === 'finish' ? now : current?.ended_at || null,
      offered_at: current?.offered_at || null,
      updated_at: now,
    }
    const { data, error } = await supabase.from('coach_shift_logs').upsert(payload, { onConflict: 'coach_id,shift_date,mountain,shift_label' }).select('*').single()
    if (error) setActionError('That shift could not be updated. Please try again or contact an administrator.')
    else setShiftLogs((currentLogs) => [...currentLogs.filter((log) => !(log.shift_date === payload.shift_date && log.mountain === payload.mountain && log.shift_label === payload.shift_label)), data as ShiftLog])
    setSavingKey('')
  }

  const currentWeekStart = dateKey(startOfWeek(new Date()))
  const currentWeekEndDate = new Date(`${currentWeekStart}T12:00:00`)
  currentWeekEndDate.setDate(currentWeekEndDate.getDate() + 6)
  const currentWeekEnd = dateKey(currentWeekEndDate)
  const completedHours = shiftLogs.reduce((total, log) => log.shift_date >= currentWeekStart && log.shift_date <= currentWeekEnd && log.started_at && log.ended_at ? total + (new Date(log.ended_at).getTime() - new Date(log.started_at).getTime()) / 3600000 : total, 0)

  const days = useMemo(() => {
    const output: Array<{ date: Date; shifts: CoachShift[] }> = []
    const cursor = new Date(range.start)
    while (cursor <= range.end) {
      const dayName = new Intl.DateTimeFormat('en-CA', { weekday: 'long' }).format(cursor)
      const shifts = matchingScheduleDays.filter(({ schedule }) => schedule.day === dayName).map(({ schedule, assignments, isLead }) => ({ schedule, assignments, isLead }))
      if (mode === 'week' || shifts.length > 0) output.push({ date: new Date(cursor), shifts })
      cursor.setDate(cursor.getDate() + 1)
    }
    return output
  }, [matchingScheduleDays, mode, range])

  const monthCells = useMemo(() => {
    const start = monthGridStart(anchor)
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start)
      date.setDate(start.getDate() + index)
      const dayName = new Intl.DateTimeFormat('en-CA', { weekday: 'long' }).format(date)
      const shifts = matchingScheduleDays.filter(({ schedule }) => schedule.day === dayName)
      return { date, shifts }
    })
  }, [anchor, matchingScheduleDays])

  function moveRange(direction: -1 | 1) {
    setAnchor((current) => {
      const next = new Date(current)
      if (mode === 'week') next.setDate(next.getDate() + direction * 7)
      else next.setMonth(next.getMonth() + direction)
      return next
    })
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <div className="mb-7">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Coach workspace</p>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">My schedule</h1>
        <p className="mt-2 text-sm text-slate-500">Your assigned shifts for the week or month.</p>
      </div>

      <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-3">
          <button onClick={() => moveRange(-1)} aria-label="Previous period" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50">‹</button>
          <div className="min-w-44 text-center"><p className="text-sm font-bold text-slate-900">{formatRange(range.start, range.end, mode)}</p><p className="mt-0.5 text-[11px] text-slate-500">{mode === 'week' ? 'Week view' : 'Month view'}</p></div>
          <button onClick={() => moveRange(1)} aria-label="Next period" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50">›</button>
          <button onClick={() => setAnchor(new Date())} className="ml-1 text-xs font-semibold text-slate-600 hover:text-slate-900">Today</button>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          {(['week', 'month'] as ViewMode[]).map((item) => <button key={item} onClick={() => setMode(item)} className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${mode === item ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>{item}</button>)}
        </div>
      </div>

      {(!scheduleIsPublished || isShowingTeamPreview) && <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"><span className="font-bold">{scheduleIsPublished ? 'Coach name not matched' : 'Sample schedule'}</span><span>{isShowingTeamPreview ? 'No shifts match your profile name, so the full schedule is view-only. Match your profile name to the roster before clocking in or offering a shift.' : 'Showing your matching shifts from the sample schedule.'} {!scheduleIsPublished && 'An admin can publish the current roster from Admin → Schedule.'}</span></div>}
      {actionError && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{actionError}</div>}
      <div className="mb-5 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">This week’s tracked hours</p><p className="mt-1 text-2xl font-bold text-slate-900">{completedHours.toFixed(2)}</p></div>
        <p className="self-center text-xs leading-5 text-slate-500">Hours count from Start shift to End shift. Shift reports can only include shifts that have been ended.</p>
      </div>
      {shiftOffers.length > 0 && <section className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4"><h2 className="text-sm font-bold text-amber-950">Shifts offered for coverage</h2><div className="mt-2 flex flex-wrap gap-2">{shiftOffers.map((offer) => <span key={offer.id} className="rounded-lg bg-white px-3 py-2 text-xs text-slate-700">{offer.coach_name} · {offer.shift_date} · {offer.mountain} ({offer.scheduled_start}–{offer.scheduled_end}) · <a className="font-semibold text-freestyle-red underline" href={`mailto:${encodeURIComponent(offer.coach_email)}?subject=${encodeURIComponent(`Coverage for ${offer.shift_date} at ${offer.mountain}`)}`}>Contact</a></span>)}</div></section>}

      {mode === 'month' ? <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="min-w-[780px]">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => <div key={day} className="px-3 py-3 text-xs font-bold text-slate-500">{day.slice(0, 3)}</div>)}</div>
          <div className="grid grid-cols-7">
            {monthCells.map(({ date, shifts }) => <div key={date.toISOString()} className={`min-h-28 border-b border-r border-slate-100 p-2 ${date.getMonth() === anchor.getMonth() ? 'bg-white' : 'bg-slate-50/70'}`}>
              <div className={`mb-2 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${date.getMonth() === anchor.getMonth() ? 'text-slate-700' : 'text-slate-300'}`}>{date.getDate()}</div>
              <div className="space-y-1">{shifts.map(({ schedule, assignments, isLead }, index) => <div key={`${schedule.mountain}-${index}`} className={`rounded-md border-l-[3px] px-2 py-1.5 ${schedule.mountain === 'Cypress Mountain' ? 'border-sky-500 bg-sky-50' : 'border-emerald-500 bg-emerald-50'}`}>
                <div className="flex items-center justify-between gap-1"><span className="truncate text-[10px] font-bold text-slate-700">{schedule.mountain.replace(' Mountain', '')}</span><span className="shrink-0 text-[9px] font-semibold text-slate-500">{schedule.time.split(/[–-]/)[0].trim()}</span></div>
                <p className="mt-1 text-[9px] font-medium text-slate-600">{isLead ? 'Lead coach' : assignments.map((assignment) => assignment.kind ? assignment.kind : assignment.position ? `#${assignment.position}` : 'Coach').join(', ')}</p>
              </div>)}</div>
            </div>)}
          </div>
        </div>
      </div> : <div className="space-y-4">
        {days.map(({ date, shifts }) => (
          <section key={date.toISOString()} className={`rounded-2xl border p-4 sm:p-5 ${shifts.length ? 'border-slate-200 bg-slate-50/70' : 'border-slate-100 bg-white'}`}>
            <div className="mb-3 flex items-center justify-between">
              <div><h2 className="text-sm font-bold text-slate-900">{new Intl.DateTimeFormat('en-CA', { weekday: 'long', month: 'short', day: 'numeric' }).format(date)}</h2><p className="mt-0.5 text-[11px] text-slate-500">{shifts.length ? `${shifts.length} shift${shifts.length === 1 ? '' : 's'}` : 'No shifts'}</p></div>
              {date.toDateString() === new Date().toDateString() && <span className="rounded-full bg-slate-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">Today</span>}
            </div>
            {shifts.length > 0 && <div className="grid gap-3 lg:grid-cols-2">{shifts.map((shift, index) => {
              const log = logFor(date, shift.schedule)
              const key = `${dateKey(date)}|${shift.schedule.mountain}|${shift.schedule.time}`
              const offered = shiftOffers.some((offer) => offer.coach_id === coach?.id && offer.shift_date === dateKey(date) && offer.mountain === shift.schedule.mountain && offer.shift_label === shift.schedule.time)
              return <CoachShiftCard key={`${shift.schedule.mountain}-${shift.schedule.day}-${index}`} shift={shift} date={date} log={log} offered={offered} busy={savingKey === key} canTrack={!isShowingTeamPreview} onAction={(action) => void saveShiftAction(date, shift.schedule, action)} />
            })}</div>}
          </section>
        ))}
        {days.length === 0 && <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center"><p className="text-sm font-semibold text-slate-800">No shifts in this month</p><p className="mt-1 text-xs text-slate-500">Try another month or switch to week view.</p></div>}
      </div>}
    </div>
  )
}
