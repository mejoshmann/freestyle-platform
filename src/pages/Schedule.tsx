import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { parseCoachRosterFile, type ParsedCoachRoster } from '../lib/coachScheduleParser'
import type { Coach } from '../types'
import type { Assignment, DaySchedule, Group } from '../types/schedule'

export const sampleSchedules: DaySchedule[] = [
  { mountain: 'Cypress Mountain', day: 'Saturday', time: '8:00 am – 2:30 pm', lead: 'Kiera L', athleteTotal: 30, groups: [
    { name: 'FUNZ', assignments: [{ position: 1, coach: 'Dexter' }] },
    { name: 'FZ', assignments: [{ position: 1, coach: 'Mark M' }, { position: 2, coach: 'Kris A' }] },
    { name: 'GZ', assignments: [{ position: 1, coach: 'Cole D' }, { position: 2, coach: 'Olivia H' }, { position: 3, coach: 'Savana G' }] },
    { name: 'CA', assignments: [{ coach: 'Gavin L', kind: 'CA' }, { coach: 'Trixie W', kind: 'CA' }] },
  ] },
  { mountain: 'Cypress Mountain', day: 'Sunday', time: '8:00 am – 2:30 pm', lead: 'Jake T', athleteTotal: 26, groups: [
    { name: 'FUNZ', assignments: [{ position: 1, coach: 'Evan S' }, { position: 2, coach: 'Myles M' }] },
    { name: 'FZ', assignments: [{ position: 1, coach: 'Elvis H' }, { position: 2, coach: 'Phoenix W' }, { position: 3, coach: 'Arya T' }] },
  ] },
  { mountain: 'Cypress Mountain', day: 'Wednesday', time: '5:30 pm – 9:00 pm', lead: 'Jake T', athleteTotal: 10, groups: [
    { name: 'NR - SKI', assignments: [{ position: 1, coach: 'Myles M' }, { position: 2, coach: 'Thinley L' }] },
  ] },
  { mountain: 'Grouse Mountain', day: 'Saturday', time: '7:00 am – 1:30 pm', lead: 'Scott R', athleteTotal: 19, groups: [
    { name: 'FUNZ', assignments: [{ position: 1, coach: 'Thinley L' }] },
    { name: 'FZ', assignments: [{ position: 1, coach: 'Arthur H' }, { position: 2, coach: 'Frank B' }] },
  ] },
  { mountain: 'Grouse Mountain', day: 'Sunday', time: '7:00 am – 1:30 pm', lead: 'Scott R', athleteTotal: 55, groups: [
    { name: 'FUNZ', assignments: [{ position: 1, coach: 'Arthur H' }, { position: 2, coach: 'Jonah M' }, { position: 3, coach: 'Jordan S' }] },
    { name: 'FZ', assignments: [{ position: 1, coach: 'Mark M' }, { position: 2, coach: 'Frank B' }, { position: 3, coach: 'Alex T' }, { position: 4, coach: 'Nick T' }] },
    { name: 'GZ', assignments: [{ position: 1, coach: 'Isaac F' }, { position: 2, coach: 'Thinley L' }, { position: 3, coach: 'Ella G' }] },
    { name: 'CA', assignments: [{ coach: 'Terrence H', kind: 'CA' }, { coach: 'Theo S', kind: 'CA' }] },
  ] },
  { mountain: 'Grouse Mountain', day: 'Tuesday', time: '5:30 pm – 9:00 pm', lead: 'Scott R', athleteTotal: 33, groups: [
    { name: 'NR', assignments: [{ position: 1, coach: 'Thinley L' }, { position: 2, coach: 'Matthew T' }, { position: 3, coach: 'Arthur H' }] },
    { name: 'EXTRA', assignments: [{ position: 4, coach: 'Fin S-L', kind: 'EXTRA' }, { position: 5, coach: 'Nick T', kind: 'EXTRA' }, { position: 6, coach: 'Frank B', kind: 'EXTRA' }] },
    { name: 'CA', assignments: [{ coach: 'Myles G', kind: 'CA' }, { coach: 'James H', kind: 'CA' }] },
  ] },
  { mountain: 'Grouse Mountain', day: 'Thursday', time: '5:30 pm – 9:00 pm', lead: 'Scott R', athleteTotal: 24, groups: [
    { name: 'NR', assignments: [{ position: 1, coach: 'Matthew T' }, { position: 2, coach: 'Arthur H' }, { position: 3, coach: 'Leo M' }, { position: 4, coach: 'Myles M' }, { position: 5, coach: 'Frank B' }] },
    { name: 'CA', assignments: [{ coach: 'Dominic P', kind: 'CA' }, { coach: 'Leo P', kind: 'CA' }] },
  ] },
]

const weekDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function dateKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function startTime(time: string) {
  return time.split(/[–-]/)[0].trim()
}

function coachKey(date: Date, schedule: DaySchedule, coach: string) {
  return `${dateKey(date)}|${schedule.mountain}|${coach}`
}

type AddedAssignment = { date: string; mountain: string; group: string; assignment: Assignment }
type CalendarLayer = 'original' | 'current' | 'attendance'
type UndoAction = { kind: 'remove'; key: string } | { kind: 'restore'; key: string } | { kind: 'add'; item: AddedAssignment }

interface RosterSourceSnapshot {
  id: string
  original_filename: string
  storage_path: string
  workbook_title: string
  source_sheet: string
  parsed_schedule: DaySchedule[]
  parse_issues: string[]
  uploaded_at: string
}

export default function Schedule({ embedded = false, coaches = [] }: { embedded?: boolean; coaches?: Coach[] }) {
  const { coach } = useAuth()
  const [view, setView] = useState<'calendar' | 'import'>('calendar')
  const [mountainFilter, setMountainFilter] = useState('All mountains')
  const [selectedFile, setSelectedFile] = useState('')
  const [notice, setNotice] = useState('')
  const [sourceError, setSourceError] = useState('')
  const [sourceLoading, setSourceLoading] = useState(true)
  const [sourceImports, setSourceImports] = useState<RosterSourceSnapshot[]>([])
  const [selectedSourceId, setSelectedSourceId] = useState('')
  const [schedules, setSchedules] = useState<DaySchedule[]>(sampleSchedules)
  const [pendingImport, setPendingImport] = useState<{ file: File; parsed: ParsedCoachRoster } | null>(null)
  const [savingImport, setSavingImport] = useState(false)
  const [publishingSchedule, setPublishingSchedule] = useState(false)
  const [removedAssignments, setRemovedAssignments] = useState<string[]>([])
  const [addedAssignments, setAddedAssignments] = useState<AddedAssignment[]>([])
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [selectedShiftKey, setSelectedShiftKey] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('')
  const [selectedCoach, setSelectedCoach] = useState('')
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null)
  const [calendarLayer, setCalendarLayer] = useState<CalendarLayer>('current')
  const [month, setMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const visibleSchedules = useMemo(() => mountainFilter === 'All mountains' ? schedules : schedules.filter((item) => item.mountain === mountainFilter), [mountainFilter, schedules])
  const mountains = ['All mountains', 'Cypress Mountain', 'Grouse Mountain']
  const previewSchedules = pendingImport?.parsed.schedules ?? schedules
  const selectedSource = sourceImports.find((item) => item.id === selectedSourceId) || null
  const availableCoachNames = useMemo(() => {
    const rosterNames = sampleSchedules.flatMap((schedule) => schedule.groups.flatMap((group) => group.assignments.map((assignment) => assignment.coach)))
    return [...new Set([...rosterNames, ...coaches.map((coach) => coach.full_name)])].sort((a, b) => a.localeCompare(b))
  }, [coaches])

  useEffect(() => {
    let active = true
    async function loadSourceImports() {
      const { data, error } = await supabase
        .from('schedule_roster_imports')
        .select('id, original_filename, storage_path, workbook_title, source_sheet, parsed_schedule, parse_issues, uploaded_at')
        .order('uploaded_at', { ascending: false })
        .limit(25)
      if (!active) return
      if (error) {
        setSourceError('Schedule storage is not available yet. Apply the new Supabase migration before importing a roster.')
        setSourceLoading(false)
        return
      }
      const imports = (data || []) as RosterSourceSnapshot[]
      setSourceImports(imports)
      if (imports[0]?.parsed_schedule?.length) {
        setSelectedSourceId(imports[0].id)
        setSchedules(imports[0].parsed_schedule)
      }
      setSourceLoading(false)
    }
    void loadSourceImports()
    return () => { active = false }
  }, [])

  async function handleRosterFile(file?: File) {
    if (!file) return
    setSelectedFile(file.name)
    setPendingImport(null)
    setNotice('Reading workbook layout…')
    try {
      const parsed = await parseCoachRosterFile(file)
      if (!parsed.schedules.length) throw new Error('No mountain day schedules were recognized. Check that this is the weekly coach roster workbook.')
      setPendingImport({ file, parsed })
      setNotice(`Parsed ${parsed.schedules.length} recurring day blocks from ${parsed.sheetName}. Review the details, then save the source snapshot to Supabase.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The workbook could not be parsed.')
    }
  }

  async function saveSourceSnapshot() {
    if (!pendingImport || !coach?.id) return
    setSavingImport(true)
    setNotice('Saving the original workbook and parsed roster to Supabase…')
    const safeFilename = pendingImport.file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const storagePath = `${coach.id}/${crypto.randomUUID()}-${safeFilename}`
    const { error: uploadError } = await supabase.storage.from('schedule-rosters').upload(storagePath, pendingImport.file, {
      contentType: pendingImport.file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      upsert: false,
    })
    if (uploadError) {
      setNotice(`Could not upload the original workbook: ${uploadError.message}`)
      setSavingImport(false)
      return
    }

    const { data, error } = await supabase.from('schedule_roster_imports').insert({
      original_filename: pendingImport.file.name,
      storage_path: storagePath,
      workbook_title: pendingImport.parsed.title,
      source_sheet: pendingImport.parsed.sheetName,
      parsed_schedule: pendingImport.parsed.schedules,
      parse_issues: pendingImport.parsed.issues,
      uploaded_by: coach.id,
    }).select('id, original_filename, storage_path, workbook_title, source_sheet, parsed_schedule, parse_issues, uploaded_at').single()

    if (error) {
      setNotice(`The file reached private storage, but its snapshot record could not be saved: ${error.message}`)
      setSavingImport(false)
      return
    }

    const snapshot = data as RosterSourceSnapshot
    setSourceImports((current) => [snapshot, ...current])
    setSelectedSourceId(snapshot.id)
    setSchedules(snapshot.parsed_schedule)
    setPendingImport(null)
    setRemovedAssignments([])
    setAddedAssignments([])
    setUndoAction(null)
    setNotice('Saved. The original workbook and parsed roster are now stored in private Supabase storage and database records.')
    setSavingImport(false)
  }

  async function publishSchedule() {
    if (!coach?.is_admin || schedules.length === 0) return
    setPublishingSchedule(true)
    const { error } = await supabase.from('published_coach_schedules').upsert({
      id: true,
      schedules,
      published_by: coach.id,
      published_at: new Date().toISOString(),
    }, { onConflict: 'id' })
    setNotice(error ? `Could not publish the coach schedule: ${error.message}` : 'Coach schedule published. Coaches can now view these shifts.')
    setPublishingSchedule(false)
  }

  function selectSourceSnapshot(sourceId: string) {
    const snapshot = sourceImports.find((item) => item.id === sourceId)
    if (!snapshot) return
    setSelectedSourceId(snapshot.id)
    setSchedules(snapshot.parsed_schedule)
    setRemovedAssignments([])
    setAddedAssignments([])
    setUndoAction(null)
  }

  async function downloadSourceSnapshot(snapshot: RosterSourceSnapshot) {
    const { data, error } = await supabase.storage.from('schedule-rosters').download(snapshot.storage_path)
    if (error || !data) {
      setNotice(`Could not download the stored source workbook: ${error?.message || 'File not found'}`)
      return
    }
    const objectUrl = URL.createObjectURL(data)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = snapshot.original_filename
    link.click()
    URL.revokeObjectURL(objectUrl)
  }
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(month.getFullYear(), month.getMonth(), 1)
    const firstMondayOffset = (firstOfMonth.getDay() + 6) % 7
    const gridStart = new Date(firstOfMonth)
    gridStart.setDate(gridStart.getDate() - firstMondayOffset)
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart)
      date.setDate(gridStart.getDate() + index)
      const dayName = new Intl.DateTimeFormat('en-CA', { weekday: 'long' }).format(date)
      return { date, schedules: visibleSchedules.filter((schedule) => schedule.day === dayName) }
    })
  }, [month, visibleSchedules])

  const scheduleKey = (schedule: DaySchedule) => `${schedule.mountain}|${schedule.day}`
  const schedulesForDate = (date: Date) => {
    const dayName = new Intl.DateTimeFormat('en-CA', { weekday: 'long' }).format(date)
    return visibleSchedules.filter((schedule) => schedule.day === dayName)
  }
  const assignmentsForDate = (date: Date, schedule: DaySchedule, group: Group, layer: CalendarLayer = 'current') => {
    if (layer === 'original' || layer === 'attendance') return group.assignments
    const removed = removedAssignments.includes(coachKey(date, schedule, '__all__'))
    const baseAssignments = removed ? [] : group.assignments.filter((assignment) => !removedAssignments.includes(coachKey(date, schedule, assignment.coach)))
    const dateAdditions = addedAssignments.filter((item) => item.date === dateKey(date) && item.mountain === schedule.mountain && item.group === group.name).map((item) => item.assignment)
    return [...baseAssignments, ...dateAdditions]
  }
  const coachesForDate = (date: Date, schedule: DaySchedule, layer: CalendarLayer = calendarLayer) => {
    const assigned = schedule.groups.flatMap((group) => assignmentsForDate(date, schedule, group, layer).map((assignment) => assignment.coach))
    if (layer === 'original' || layer === 'attendance') return [...new Set([schedule.lead, ...assigned])]
    const lead = removedAssignments.includes(coachKey(date, schedule, '__all__')) || removedAssignments.includes(coachKey(date, schedule, schedule.lead)) ? [] : [schedule.lead]
    return [...new Set([...lead, ...assigned])]
  }
  const removedCoachesForDate = (date: Date, schedule: DaySchedule) => [...new Set([schedule.lead, ...schedule.groups.flatMap((group) => group.assignments.map((assignment) => assignment.coach))])]
    .filter((coachName) => removedAssignments.includes(coachKey(date, schedule, coachName)))
  const restoreCoachForDate = (date: Date, schedule: DaySchedule, coachName: string) => {
    const key = coachKey(date, schedule, coachName)
    if (!removedAssignments.includes(key)) return
    setRemovedAssignments((current) => current.filter((item) => item !== key))
    setUndoAction({ kind: 'restore', key })
  }
  const openDayEditor = (date: Date, switchToCurrent = false, preferredScheduleKey?: string) => {
    if (calendarLayer !== 'current' && !switchToCurrent) return
    if (switchToCurrent) setCalendarLayer('current')
    setSelectedDate(date)
    const daySchedules = schedulesForDate(date)
    const first = daySchedules.find((schedule) => scheduleKey(schedule) === preferredScheduleKey) || daySchedules[0]
    setSelectedShiftKey(first ? scheduleKey(first) : '')
    setSelectedGroup(first?.groups[0]?.name || '')
    setSelectedCoach('')
  }
  const removeCoachFromDate = (date: Date, schedule: DaySchedule, coachName: string) => {
    const additionIndex = addedAssignments.findIndex((item) => item.date === dateKey(date) && item.mountain === schedule.mountain && item.assignment.coach === coachName)
    if (additionIndex >= 0) {
      const item = addedAssignments[additionIndex]
      setAddedAssignments((current) => current.filter((_, index) => index !== additionIndex))
      setUndoAction({ kind: 'add', item })
      return
    }
    const key = coachKey(date, schedule, coachName)
    if (removedAssignments.includes(key)) return
    setRemovedAssignments((current) => [...current, key])
    setUndoAction({ kind: 'remove', key })
  }
  const undoLastChange = () => {
    if (!undoAction) return
    if (undoAction.kind === 'remove') setRemovedAssignments((current) => current.filter((key) => key !== undoAction.key))
    else if (undoAction.kind === 'restore') setRemovedAssignments((current) => [...current, undoAction.key])
    else setAddedAssignments((current) => [...current, undoAction.item])
    setUndoAction(null)
  }
  const selectedSchedule = selectedDate
    ? schedulesForDate(selectedDate).find((schedule) => scheduleKey(schedule) === selectedShiftKey)
    : undefined
  const selectedGroupData = selectedSchedule?.groups.find((group) => group.name === selectedGroup)
  const isCoachAlreadyAssigned = Boolean(selectedDate && selectedSchedule && coachesForDate(selectedDate, selectedSchedule).some((name) => name.toLocaleLowerCase() === selectedCoach.trim().toLocaleLowerCase()))
  const addCoachToDate = () => {
    if (!selectedDate || !selectedSchedule || !selectedGroupData || !selectedCoach || isCoachAlreadyAssigned) return
    const existingAssignments = assignmentsForDate(selectedDate, selectedSchedule, selectedGroupData)
    const isCAGroup = selectedGroupData.name === 'CA'
    const highestPosition = existingAssignments.reduce((highest, assignment) => Math.max(highest, assignment.position || 0), 0)
    const assignment: Assignment = {
      coach: selectedCoach.trim(),
      ...(!isCAGroup ? { position: highestPosition + 1 } : {}),
      ...(isCAGroup ? { kind: 'CA' as const } : selectedGroupData.name === 'EXTRA' ? { kind: 'EXTRA' as const } : {}),
    }
    const item = { date: dateKey(selectedDate), mountain: selectedSchedule.mountain, group: selectedGroupData.name, assignment }
    setAddedAssignments((current) => [...current, item])
    setUndoAction({ kind: 'add', item })
  }

  return (
    <div className={embedded ? 'mt-5' : 'mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10'}>
      <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400"><span className="h-2 w-2 rounded-full bg-freestyle-red" /> Coach operations</div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Schedule</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Review the saved roster source and manager assignment overlay.</p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button onClick={() => setView('calendar')} className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${view === 'calendar' ? 'bg-slate-900 text-white shadow' : 'text-slate-500 hover:text-slate-900'}`}>Monthly calendar</button>
          <button onClick={() => setView('import')} className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${view === 'import' ? 'bg-slate-900 text-white shadow' : 'text-slate-500 hover:text-slate-900'}`}>Roster import</button>
        </div>
      </div>

      {view === 'calendar' ? <>
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Source roster</p><p className="mt-1 text-xs font-semibold text-slate-800">{selectedSource ? selectedSource.original_filename : 'Sample preview · no source roster saved yet'}</p></div>
          <div className="flex flex-wrap items-center gap-2">
            {sourceImports.length > 1 && <select aria-label="Choose saved roster source" value={selectedSourceId} onChange={(event) => selectSourceSnapshot(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">{sourceImports.map((item) => <option key={item.id} value={item.id}>{item.original_filename} · {new Date(item.uploaded_at).toLocaleDateString()}</option>)}</select>}
            {selectedSource && <button onClick={() => void downloadSourceSnapshot(selectedSource)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Download original</button>}
            <button onClick={() => setView('import')} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800">Upload source roster</button>
          </div>
        </div>
        {sourceLoading && <p className="mb-3 text-xs text-slate-500">Loading saved schedule from Supabase…</p>}
        {sourceError && <p role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">{sourceError}</p>}
        <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-center gap-3">
            <button aria-label="Previous month" onClick={() => setMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))} className="rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-600 hover:bg-slate-50">‹</button>
            <div className="min-w-40 text-center"><p className="text-sm font-bold text-slate-900">{new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' }).format(month)}</p><p className="mt-0.5 text-[11px] text-slate-500">Monthly view</p></div>
            <button aria-label="Next month" onClick={() => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))} className="rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-600 hover:bg-slate-50">›</button>
            <button onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)) }} className="ml-1 text-xs font-semibold text-slate-600 hover:text-slate-900">Today</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Filter by mountain" value={mountainFilter} onChange={(event) => setMountainFilter(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none focus:border-slate-400">
              {mountains.map((mountain) => <option key={mountain}>{mountain}</option>)}
            </select>
            <button onClick={() => { setNotice(''); setView('import') }} className="rounded-xl bg-freestyle-red px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-95">Prepare season</button>
          </div>
        </div>
        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap rounded-xl bg-slate-100 p-1">
            {([['original', 'Original roster'], ['current', 'Current assignments'], ['attendance', 'Attendance']] as const).map(([layer, label]) => <button key={layer} onClick={() => setCalendarLayer(layer)} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${calendarLayer === layer ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>{label}</button>)}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sky-500" />Cypress Mountain</span><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />Grouse Mountain</span></div>
        </div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{visibleSchedules.length} recurring weekly shifts</span><span>{calendarLayer === 'current' ? 'Click a coach to remove them; click a date to add or restore a coach' : calendarLayer === 'original' ? 'Read-only view of the imported source roster' : 'Actual attendance is separate from roster assignments'}</span></div>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="min-w-[980px]">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">{weekDays.map((day) => <div key={day} className="px-3 py-3 text-xs font-bold text-slate-500">{day}</div>)}</div>
            <div className="grid grid-cols-7">
              {calendarDays.map(({ date, schedules: daySchedules }) => {
                const inMonth = date.getMonth() === month.getMonth()
                return <div key={dateKey(date)} className={`min-h-36 border-b border-r border-slate-100 p-2 ${inMonth ? 'bg-white' : 'bg-slate-50/70'}`}>
                  <div className="mb-2 flex items-center justify-between gap-1">
                    <button onClick={() => openDayEditor(date)} disabled={calendarLayer !== 'current'} className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${calendarLayer === 'current' ? 'hover:bg-slate-100' : 'cursor-default'} ${inMonth ? 'text-slate-700' : 'text-slate-300'}`} aria-label={`Edit ${date.toLocaleDateString()}`}>{date.getDate()}</button>
                    {daySchedules.length === 0 && <button onClick={() => openDayEditor(date, true)} aria-label={`Add coach on ${date.toLocaleDateString()}`} className="inline-flex items-center gap-1 rounded-md border border-freestyle-red/20 bg-freestyle-red/5 px-2 py-1 text-[10px] font-bold text-freestyle-red shadow-sm hover:bg-freestyle-red/10 focus:outline-none focus:ring-2 focus:ring-freestyle-red/30"><span className="text-sm leading-none">+</span><span>Add coach</span></button>}
                  </div>
                  <div className="space-y-1.5">{daySchedules.map((schedule, index) => {
                    const cypress = schedule.mountain === 'Cypress Mountain'
                    return <div key={`${schedule.mountain}-${index}`} className={`rounded-md border-l-[3px] px-2 py-1.5 ${cypress ? 'border-sky-500 bg-sky-50' : 'border-emerald-500 bg-emerald-50'}`}>
                      <div className="flex items-center justify-between gap-1"><span className={`truncate text-[10px] font-bold ${cypress ? 'text-sky-800' : 'text-emerald-800'}`}>{cypress ? 'Cypress' : 'Grouse'}</span><span className="shrink-0 text-[9px] font-semibold text-slate-500">{startTime(schedule.time)}</span></div>
                      {calendarLayer === 'attendance' ? <p className="mt-1 rounded bg-white/70 px-1 py-1 text-[9px] leading-3 text-slate-500">Attendance records not connected</p> : <>
                        <div className="mt-1 flex flex-wrap items-center gap-1">{coachesForDate(date, schedule, calendarLayer).map((coachName) => calendarLayer === 'current' ? <button key={coachName} onClick={() => removeCoachFromDate(date, schedule, coachName)} title={`Remove ${coachName} from this date`} aria-label={`Remove ${coachName} from ${schedule.mountain} on ${date.toLocaleDateString()}`} className="rounded bg-white/80 px-1 py-0.5 text-left text-[9px] leading-3 text-slate-700 hover:bg-rose-100 hover:text-rose-800">{coachName}<span className="ml-1 text-rose-500">×</span></button> : <span key={coachName} className="rounded bg-white/80 px-1 py-0.5 text-[9px] leading-3 text-slate-700">{coachName}</span>)}
                          <button onClick={() => openDayEditor(date, true, scheduleKey(schedule))} title={`Add a coach to ${schedule.mountain}`} aria-label={`Add coach to ${schedule.mountain} on ${date.toLocaleDateString()}`} className="shrink-0 rounded-md border border-freestyle-red/25 bg-white px-1.5 py-0.5 text-[9px] font-bold leading-3 text-freestyle-red hover:bg-freestyle-red/10">+ Add</button>
                        </div>
                        {calendarLayer === 'current' && removedCoachesForDate(date, schedule).length > 0 && <div className="mt-1 border-t border-slate-200/70 pt-1"><p className="mb-1 text-[8px] font-bold uppercase tracking-wide text-slate-400">Removed</p><div className="flex flex-wrap gap-1">{removedCoachesForDate(date, schedule).map((coachName) => <button key={coachName} onClick={() => restoreCoachForDate(date, schedule, coachName)} title={`Restore ${coachName} to this date`} className="rounded bg-slate-200/70 px-1 py-0.5 text-left text-[9px] leading-3 text-slate-400 line-through hover:bg-emerald-100 hover:text-emerald-700">{coachName}<span className="ml-1 no-underline">↶</span></button>)}</div></div>}
                      </>}
                    </div>
                  })}</div>
                </div>
              })}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"><span><strong>{calendarLayer === 'original' ? 'Original roster.' : calendarLayer === 'attendance' ? 'Attendance view.' : 'Current schedule overlay.'}</strong> {calendarLayer === 'original' ? 'This is the unchanged source template.' : calendarLayer === 'attendance' ? 'Actual attendance records will be displayed here when attendance is connected.' : 'Manager edits are layered over the original template. Preview changes reset on refresh.'}</span>{calendarLayer === 'current' && undoAction && <button onClick={undoLastChange} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-amber-900 shadow-sm hover:bg-amber-100">Undo last change</button>}</div>
      </> : <>
        <div className="mb-6 grid gap-4 lg:grid-cols-[1.05fr_1.95fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Step 1 · Source roster</p>
            <h2 className="mt-2 text-lg font-bold text-slate-900">Upload weekly workbook</h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">The original workbook is kept in private Supabase Storage, with its parsed weekly schedule saved for the Admin calendar.</p>
            <label className="mt-5 flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center transition hover:border-slate-300 hover:bg-slate-100">
              <svg className="mb-3 h-8 w-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></svg>
              <span className="text-sm font-semibold text-slate-700">{selectedFile || 'Choose the coach roster workbook'}</span><span className="mt-1 text-xs text-slate-400">Excel or CSV · source versions are retained</span>
              <input className="sr-only" type="file" accept=".xlsx,.xls,.csv" onChange={(event) => { void handleRosterFile(event.currentTarget.files?.[0]) }} />
            </label>
            {pendingImport && <button onClick={() => void saveSourceSnapshot()} disabled={savingImport} className="mt-4 w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60">{savingImport ? 'Saving source snapshot…' : 'Save original source to Supabase'}</button>}
            {notice && <p role="status" className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs leading-5 text-sky-800">{notice}</p>}
            {sourceError && <p role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">{sourceError}</p>}
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div><p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Step 2 · Parsed preview</p><h2 className="mt-1 text-lg font-bold text-slate-900">{pendingImport?.parsed.title || selectedSource?.workbook_title || 'Current roster snapshot'}</h2></div>
              <span className="inline-flex w-fit items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {previewSchedules.length} day blocks found</span>
            </div>
            <div className="grid gap-px bg-slate-100 sm:grid-cols-3">
              {[[String(new Set(previewSchedules.map((item) => item.mountain)).size), 'mountains'], [String(previewSchedules.length), 'recurring shifts'], [String(previewSchedules.reduce((total, item) => total + item.groups.length, 0)), 'group sections']].map(([number, label]) => <div key={label} className="bg-white px-5 py-4"><p className="text-xl font-bold text-slate-900">{number}</p><p className="mt-0.5 text-xs text-slate-500">{label}</p></div>)}
            </div>
            <div className="p-5 sm:p-6">
              <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold text-slate-800">Parser checks</h3><span className={`text-xs font-medium ${pendingImport?.parsed.issues.length || selectedSource?.parse_issues.length ? 'text-amber-700' : 'text-emerald-700'}`}>{pendingImport?.parsed.issues.length || selectedSource?.parse_issues.length ? `${pendingImport?.parsed.issues.length || selectedSource?.parse_issues.length} to review` : 'No structural issues'}</span></div>
              <div className="space-y-2">
                {(pendingImport?.parsed.issues || selectedSource?.parse_issues || []).length ? (pendingImport?.parsed.issues || selectedSource?.parse_issues || []).map((issue) => <div key={issue} className="flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50/60 px-3.5 py-3"><span className="mt-0.5 text-amber-600">●</span><p className="text-xs leading-5 text-slate-700">{issue}</p></div>) : <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3.5 py-3 text-xs leading-5 text-emerald-800">The roster sections, shift times, groups, assignments, and athlete totals were parsed. Coach account matching remains a separate step.</div>}
              </div>
            </div>
          </section>
        </div>
        <div className="mb-4 flex items-end justify-between gap-4"><div><h2 className="text-lg font-bold text-slate-900">Recognized day blocks</h2><p className="mt-1 text-sm text-slate-500">Assignments, group labels, lead coaches, and athlete totals stay distinct.</p></div><button onClick={() => setView('calendar')} className="shrink-0 text-sm font-semibold text-slate-600 hover:text-slate-900">Back to monthly calendar</button></div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="hidden grid-cols-[1.1fr_0.9fr_1fr_1.3fr_0.55fr] gap-4 bg-slate-50 px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 md:grid"><span>Mountain / day</span><span>Time</span><span>Lead</span><span>Groups / coaches</span><span>Athletes</span></div>
          {previewSchedules.map((schedule) => <div key={`${schedule.mountain}-${schedule.day}`} className="grid gap-2 border-t border-slate-100 px-5 py-4 md:grid-cols-[1.1fr_0.9fr_1fr_1.3fr_0.55fr] md:items-start md:gap-4">
            <div><p className="text-xs font-bold text-slate-900">{schedule.day}</p><p className={`mt-1 text-[10px] font-semibold ${schedule.mountain === 'Cypress Mountain' ? 'text-sky-700' : 'text-emerald-700'}`}>{schedule.mountain}</p></div>
            <p className="text-xs text-slate-600">{schedule.time}</p><p className="text-xs text-slate-700">{schedule.lead}</p>
            <div className="flex flex-wrap gap-1.5">{schedule.groups.map((group) => <span key={group.name} className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{group.name}<span className="ml-1 text-slate-400">{group.assignments.length}</span></span>)}</div>
            <p className="text-xs font-bold text-slate-800">{schedule.athleteTotal}</p>
          </div>)}
        </div>
        <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4"><h3 className="text-sm font-bold text-slate-900">Saved source history</h3><p className="mt-1 text-xs text-slate-500">Original workbooks are retained as private snapshots in Supabase.</p></div>
          {sourceLoading ? <p className="px-5 py-4 text-xs text-slate-500">Loading saved snapshots…</p> : sourceImports.length === 0 ? <p className="px-5 py-4 text-xs text-slate-500">No uploaded source snapshots yet.</p> : sourceImports.map((snapshot) => <div key={snapshot.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
            <div><p className="text-xs font-semibold text-slate-800">{snapshot.original_filename}</p><p className="mt-0.5 text-[10px] text-slate-500">{snapshot.workbook_title} · {new Date(snapshot.uploaded_at).toLocaleString()} · {snapshot.parsed_schedule.length} weekly shifts</p></div>
            <div className="flex gap-2"><button onClick={() => selectSourceSnapshot(snapshot.id)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Load source</button><button onClick={() => void downloadSourceSnapshot(snapshot)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Download</button></div>
          </div>)}
        </div>
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"><p className="text-xs leading-5 text-slate-500">Publish the recurring shift roster to coach accounts. Per-date manager edits are currently a preview and are not included.</p><button onClick={() => void publishSchedule()} disabled={!coach?.is_admin || publishingSchedule || schedules.length === 0} className="rounded-xl bg-freestyle-red px-5 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{publishingSchedule ? 'Publishing…' : 'Publish to coaches'}</button></div>
      </>}
      {selectedDate && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-3 sm:p-6" onClick={() => setSelectedDate(null)}>
        <section role="dialog" aria-modal="true" aria-labelledby="schedule-day-title" onClick={(event) => event.stopPropagation()} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
          <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-100 bg-white px-5 py-4 sm:px-6">
            <div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">Edit day assignments</p><h2 id="schedule-day-title" className="mt-1 text-lg font-bold text-slate-900">{new Intl.DateTimeFormat('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(selectedDate)}</h2></div>
            <button onClick={() => setSelectedDate(null)} aria-label="Close day editor" className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700">×</button>
          </div>
          <div className="space-y-5 p-5 sm:p-6">
            {schedulesForDate(selectedDate).length === 0 ? <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">There is no recurring shift on this weekday in the roster template.</div> : <>
              <div className="space-y-4">
                {schedulesForDate(selectedDate).map((schedule) => <div key={scheduleKey(schedule)} className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-slate-900">{schedule.mountain}</h3><p className="mt-1 text-xs text-slate-500">{schedule.time} · Lead: {schedule.lead}</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">{schedule.day} template</span></div>
                  <div className="space-y-3">{schedule.groups.map((group) => <div key={group.name}>
                    <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">{group.name}</p>
                    <div className="flex flex-wrap gap-2">{assignmentsForDate(selectedDate, schedule, group).length ? assignmentsForDate(selectedDate, schedule, group).map((assignment, index) => <span key={`${assignment.coach}-${index}`} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pl-2.5 pr-1 text-xs font-medium text-slate-700">{assignment.position !== undefined && <span className="text-[10px] font-bold text-slate-400">{assignment.position}.</span>}{assignment.coach}{assignment.kind && <span className="text-[9px] font-bold text-slate-400">{assignment.kind}</span>}<button onClick={() => removeCoachFromDate(selectedDate, schedule, assignment.coach)} aria-label={`Remove ${assignment.coach} from ${group.name}`} className="rounded-md px-1.5 py-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700">×</button></span>) : <span className="text-xs text-slate-400">No assignments</span>}</div>
                  </div>)}</div>
                </div>)}
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <h3 className="text-sm font-bold text-slate-900">Add a coach to this day</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <label className="text-[11px] font-semibold text-slate-500">Shift<select value={selectedShiftKey} onChange={(event) => { const next = schedulesForDate(selectedDate).find((schedule) => scheduleKey(schedule) === event.target.value); setSelectedShiftKey(event.target.value); setSelectedGroup(next?.groups[0]?.name || '') }} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800"><option value="">Select shift</option>{schedulesForDate(selectedDate).map((schedule) => <option key={scheduleKey(schedule)} value={scheduleKey(schedule)}>{schedule.mountain} · {startTime(schedule.time)}</option>)}</select></label>
                  <label className="text-[11px] font-semibold text-slate-500">Group<select value={selectedGroup} onChange={(event) => setSelectedGroup(event.target.value)} disabled={!selectedSchedule} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 disabled:bg-slate-100">{selectedSchedule?.groups.map((group) => <option key={group.name} value={group.name}>{group.name}</option>)}</select></label>
                  <label className="text-[11px] font-semibold text-slate-500">Search or enter coach<input type="text" value={selectedCoach} onChange={(event) => setSelectedCoach(event.target.value)} placeholder="Search the roster or type a fill-in" className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400" /></label>
                </div>
                <div className="mt-3 rounded-lg border border-slate-200 bg-white p-2.5">
                  <div className="mb-2 flex items-center justify-between gap-2"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">All coaches · any mountain or group</p><span className="text-[10px] text-slate-400">{availableCoachNames.length} names</span></div>
                  <div className="grid max-h-36 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                    {availableCoachNames.filter((name) => !selectedCoach.trim() || name.toLocaleLowerCase().includes(selectedCoach.trim().toLocaleLowerCase())).map((name) => <button type="button" key={name} onClick={() => setSelectedCoach(name)} className={`rounded-md px-2.5 py-2 text-left text-xs font-medium ${selectedCoach === name ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>{name}</button>)}
                    {availableCoachNames.filter((name) => !selectedCoach.trim() || name.toLocaleLowerCase().includes(selectedCoach.trim().toLocaleLowerCase())).length === 0 && <p className="px-2 py-2 text-xs text-slate-500 sm:col-span-2">No roster match. The typed name can be added as a fill-in.</p>}
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-3"><p className="text-[11px] text-slate-500">Any coach can be assigned across mountains and groups. New names are kept as fill-ins in this preview.</p><button onClick={addCoachToDate} disabled={!selectedSchedule || !selectedGroupData || !selectedCoach.trim() || isCoachAlreadyAssigned} className="shrink-0 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300">{isCoachAlreadyAssigned ? 'Already assigned' : 'Add coach'}</button></div>
              </div>
            </>}
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4"><p className="text-[11px] text-amber-700">Preview edits are temporary and are not saved yet.</p><button onClick={() => setSelectedDate(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Done</button></div>
          </div>
        </section>
      </div>}
    </div>
  )
}
