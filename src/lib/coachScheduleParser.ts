import * as XLSX from 'xlsx'
import type { Assignment, DaySchedule, Group } from '../types/schedule'

export interface ParsedCoachRoster {
  title: string
  sheetName: string
  schedules: DaySchedule[]
  issues: string[]
}

const dayNames: Record<string, string> = {
  MONDAY: 'Monday', MONDAYS: 'Monday',
  TUESDAY: 'Tuesday', TUESDAYS: 'Tuesday',
  WEDNESDAY: 'Wednesday', WEDNESDAYS: 'Wednesday',
  THURSDAY: 'Thursday', THURSDAYS: 'Thursday',
  FRIDAY: 'Friday', FRIDAYS: 'Friday',
  SATURDAY: 'Saturday', SATURDAYS: 'Saturday',
  SUNDAY: 'Sunday', SUNDAYS: 'Sunday',
}

const normalize = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()
const upper = (value: unknown) => normalize(value).toLocaleUpperCase().replace(/\s*:\s*$/, '')

function isMountainTitle(value: string) {
  return /\b(CYPRESS|GROUSE)\s+MOUNTAIN\b/i.test(value)
}

function parseDayHeader(value: string) {
  return dayNames[upper(value)]
}

function parseTime(value: string) {
  return normalize(value).replace(/\s*[-–]\s*/, ' – ')
}

function cell(row: unknown[] | undefined, index: number) {
  return normalize(row?.[index])
}

function parseAssignmentPosition(value: string) {
  const match = value.match(/^\s*(\d+)\s*\)/)
  return match ? Number(match[1]) : undefined
}

function parseSheet(sheet: XLSX.WorkSheet, sheetName: string): ParsedCoachRoster {
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }) as unknown[][]
  const title = matrix.flatMap((row) => row.map(normalize)).find(Boolean) || sheetName
  const mountainRows: Array<{ row: number; mountain: string }> = []
  matrix.forEach((row, rowIndex) => row.forEach((value) => {
    const text = normalize(value)
    if (isMountainTitle(text)) {
      const mountain = /CYPRESS/i.test(text) ? 'Cypress Mountain' : 'Grouse Mountain'
      if (!mountainRows.some((item) => item.row === rowIndex && item.mountain === mountain)) mountainRows.push({ row: rowIndex, mountain })
    }
  }))
  mountainRows.sort((a, b) => a.row - b.row)

  const schedules: DaySchedule[] = []
  const issues: string[] = []
  if (!mountainRows.length) issues.push('No Cypress Mountain or Grouse Mountain section was found.')

  for (let sectionIndex = 0; sectionIndex < mountainRows.length; sectionIndex++) {
    const section = mountainRows[sectionIndex]
    const sectionEnd = mountainRows[sectionIndex + 1]?.row ?? matrix.length
    let headerRow = -1
    const dayBlocks: Array<{ base: number; day: string }> = []

    for (let rowIndex = section.row + 1; rowIndex < sectionEnd; rowIndex++) {
      const row = matrix[rowIndex] || []
      const blocks = row.flatMap((value, base) => {
        const day = parseDayHeader(normalize(value))
        const isBlock = day && upper(row[base + 1]) === 'GROUPS' && upper(row[base + 2]) === 'COACH'
        return isBlock ? [{ base, day }] : []
      })
      if (blocks.length) {
        headerRow = rowIndex
        dayBlocks.push(...blocks)
        break
      }
    }

    if (headerRow < 0) {
      issues.push(`${section.mountain}: no day header row with GROUPS and COACH columns was found.`)
      continue
    }

    for (const block of dayBlocks) {
      const time = parseTime(cell(matrix[headerRow + 1], block.base))
      const leadText = cell(matrix[headerRow + 2], block.base)
      const lead = leadText.replace(/^LEAD\s*:\s*/i, '').trim()
      let athleteTotal: number | null = null
      let currentGroup: string | null = null
      const groups: Group[] = []

      for (let rowIndex = headerRow + 3; rowIndex < sectionEnd; rowIndex++) {
        const row = matrix[rowIndex] || []
        const headingCell = cell(row, block.base)
        const positionCell = cell(row, block.base + 1)
        const coachName = cell(row, block.base + 2)

        if (/TOTAL\s+ATHLETES/i.test(headingCell)) {
          const total = Number(positionCell)
          if (Number.isFinite(total)) athleteTotal = total
          break
        }

        const designationHeading = positionCell.match(/^\s*(CA|EXTRA)\s*:?\s*$/i)?.[1]?.toLocaleUpperCase()
        if (headingCell && !/^LEAD\s*:/i.test(headingCell)) {
          currentGroup = headingCell.replace(/\s*:\s*$/, '')
        }
        const position = parseAssignmentPosition(positionCell)
        const isGroupHeadingInPositionColumn = Boolean(positionCell && position === undefined && !designationHeading)
        if (designationHeading) currentGroup = designationHeading
        else if (isGroupHeadingInPositionColumn) currentGroup = positionCell.replace(/\s*:\s*$/, '')

        if (!currentGroup && (coachName || position !== undefined)) {
          issues.push(`${section.mountain} ${block.day}: an assignment on row ${rowIndex + 1} has no group heading.`)
          currentGroup = 'UNASSIGNED'
        }

        if (!currentGroup) continue
        let group = groups.find((item) => item.name === currentGroup)
        if (!group) {
          group = { name: currentGroup, assignments: [] }
          groups.push(group)
        }

        if (coachName || position !== undefined) {
          const assignment: Assignment = { coach: coachName }
          const implicitFirstPosition = isGroupHeadingInPositionColumn && currentGroup !== 'CA' && currentGroup !== 'EXTRA'
          if (position !== undefined) assignment.position = position
          else if (coachName && implicitFirstPosition) assignment.position = 1
          if (currentGroup === 'CA') assignment.kind = 'CA'
          if (currentGroup === 'EXTRA') assignment.kind = 'EXTRA'
          group.assignments.push(assignment)
          if (!coachName) issues.push(`${section.mountain} ${block.day}: position ${position ?? ''} in ${currentGroup} has no coach name.`)
        }
      }

      if (!time) issues.push(`${section.mountain} ${block.day}: shift time is missing.`)
      if (!lead) issues.push(`${section.mountain} ${block.day}: lead coach is missing.`)
      if (athleteTotal === null) issues.push(`${section.mountain} ${block.day}: athlete total was not found.`)
      schedules.push({
        mountain: section.mountain,
        day: block.day,
        time,
        lead,
        athleteTotal: athleteTotal ?? 0,
        groups,
      })
    }
  }

  return { title, sheetName, schedules, issues }
}

export async function parseCoachRosterFile(file: File): Promise<ParsedCoachRoster> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true })
  const sheetName = workbook.SheetNames.find((name) => /MASTER/i.test(name)) || workbook.SheetNames[0]
  if (!sheetName) throw new Error('The workbook has no sheets.')
  return parseSheet(workbook.Sheets[sheetName], sheetName)
}
