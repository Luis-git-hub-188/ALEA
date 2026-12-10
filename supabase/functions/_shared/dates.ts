// Keep in sync with src/lib/dates.js. These are the starting reminder rules.

export const BIRTHDAY_REMINDER_DAY = 1
export const CHRISTMAS_REMINDER_DAYS = [1, 8, 15, 22]
export const CHRISTMAS_REFERENCE_DAY = 24
export const LEAP_DAY_FALLBACK = 28
export const MAX_EMAILS_PER_RUN = 250

export const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember'
]

export interface CalendarDate {
  year: number
  month: number
  day: number
  iso: string
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

export function berlinToday(now = new Date()): CalendarDate {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now)
  const [year, month, day] = iso.split('-').map(Number)
  return { year, month, day, iso }
}

export function toIso(parts: {
  year: number
  month: number
  day: number
}): string {
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

export function birthdayInYear(month: number, day: number, year: number) {
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return { year, month: 2, day: LEAP_DAY_FALLBACK }
  }
  return { year, month, day }
}

export function birthdayFallsIn(
  birthIso: string,
  year: number,
  month: number
): boolean {
  const [, birthMonth, birthDay] = birthIso.slice(0, 10).split('-').map(Number)
  if (!birthMonth || !birthDay) return false
  const occurrence = birthdayInYear(birthMonth, birthDay, year)
  return occurrence.year === year && occurrence.month === month
}

export function birthdayReminderTarget(today: CalendarDate) {
  if (today.day !== BIRTHDAY_REMINDER_DAY) return null
  if (today.month === 12) return { year: today.year + 1, month: 1 }
  return { year: today.year, month: today.month + 1 }
}

export function isChristmasReminderDay(today: CalendarDate): boolean {
  return today.month === 12 && CHRISTMAS_REMINDER_DAYS.includes(today.day)
}

export function formatIso(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-')
  if (!year || !month || !day) return iso
  return `${day}.${month}.${year}`
}
