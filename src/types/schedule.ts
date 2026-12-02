export type Assignment = { position?: number; coach: string; kind?: 'CA' | 'EXTRA' }
export type Group = { name: string; assignments: Assignment[] }
export type DaySchedule = {
  day: string
  time: string
  lead: string
  mountain: string
  athleteTotal: number
  groups: Group[]
}
