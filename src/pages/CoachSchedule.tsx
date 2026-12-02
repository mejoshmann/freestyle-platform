import { useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { sampleSchedules } from './Schedule'
import type { Assignment, DaySchedule } from '../types/schedule'

type ViewMode = 'week' | 'month'
type CoachShift = { schedule: DaySchedule; assignments: Assignment[]; isLead: boolean }

function startOfWeek(date: Date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const offset = (result.getDay() + 6) % 7
  result.setDate(result.getDate() - offset)
  return result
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

function CoachShiftCard({ shift }: { shift: CoachShift }) {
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
    </article>
  )
}

export default function CoachSchedule() {
  const { coach } = useAuth()
  const [mode, setMode] = useState<ViewMode>('week')
  const [anchor, setAnchor] = useState(() => new Date())
  const fullName = coach?.full_name || ''
  const matchingScheduleDays = useMemo(() => sampleSchedules.map((schedule) => ({
    schedule,
    assignments: schedule.groups.flatMap((group) => group.assignments.filter((assignment) => sameCoach(assignment.coach, fullName))),
    isLead: sameCoach(schedule.lead, fullName),
  })).filter((item) => item.assignments.length > 0 || item.isLead), [fullName])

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

      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"><span className="font-bold">Preview data</span><span>This screen still uses the 2025–26 sample. Live shifts will appear after the manager matches roster names to coach accounts and publishes dated assignments.</span></div>

      {matchingScheduleDays.length === 0 && <div className="mb-5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">No sample assignments match your profile name. Your live schedule will appear after the manager matches your roster entry.</div>}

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
            {shifts.length > 0 && <div className="grid gap-3 lg:grid-cols-2">{shifts.map((shift, index) => <CoachShiftCard key={`${shift.schedule.mountain}-${shift.schedule.day}-${index}`} shift={shift} />)}</div>}
          </section>
        ))}
        {days.length === 0 && <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center"><p className="text-sm font-semibold text-slate-800">No shifts in this month</p><p className="mt-1 text-xs text-slate-500">Try another month or switch to week view.</p></div>}
      </div>}
    </div>
  )
}
