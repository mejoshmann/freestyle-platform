import type { DaySchedule } from '../types/schedule'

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
