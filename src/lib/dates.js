// Start values for reminders. Keep in sync with supabase/functions/_shared/dates.ts.

export const BIRTHDAY_REMINDER_DAY = 1
export const CHRISTMAS_REMINDER_DAYS = [1, 8, 15, 22]
export const CHRISTMAS_REFERENCE_DAY = 24
export const LEAP_DAY_FALLBACK = 28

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

export function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

export function berlinToday(now = new Date()) {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now)
  const [year, month, day] = iso.split('-').map(Number)
  return { year, month, day, iso }
}

export function berlinHour(now = new Date()) {
  const value = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    hourCycle: 'h23'
  }).format(now)
  return Number(value)
}

export function toIso(parts) {
  const year = String(parts.year).padStart(4, '0')
  const month = String(parts.month).padStart(2, '0')
  const day = String(parts.day).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseIso(iso) {
  if (!iso) return null
  const [year, month, day] = String(iso).slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return null
  return { year, month, day, iso: String(iso).slice(0, 10) }
}

export function compareDates(a, b) {
  if (a.year !== b.year) return a.year - b.year
  if (a.month !== b.month) return a.month - b.month
  return a.day - b.day
}

export function birthdayInYear(month, day, year) {
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return { year, month: 2, day: LEAP_DAY_FALLBACK }
  }
  return { year, month, day }
}

export function nextBirthday(birthIso, today) {
  const birth = parseIso(birthIso)
  if (!birth) return null
  const thisYear = birthdayInYear(birth.month, birth.day, today.year)
  if (compareDates(thisYear, today) >= 0)
    return { ...thisYear, iso: toIso(thisYear) }
  const following = birthdayInYear(birth.month, birth.day, today.year + 1)
  return { ...following, iso: toIso(following) }
}

export function birthdayFallsIn(birthIso, year, month) {
  const birth = parseIso(birthIso)
  if (!birth) return false
  const occurrence = birthdayInYear(birth.month, birth.day, year)
  return occurrence.year === year && occurrence.month === month
}

export function nextChristmasYear(today) {
  if (today.month === 12 && today.day > CHRISTMAS_REFERENCE_DAY)
    return today.year + 1
  return today.year
}

export function christmasDate(year) {
  const parts = { year, month: 12, day: CHRISTMAS_REFERENCE_DAY }
  return { ...parts, iso: toIso(parts) }
}

export function birthdayReminderTarget(today) {
  if (today.day !== BIRTHDAY_REMINDER_DAY) return null
  if (today.month === 12) return { year: today.year + 1, month: 1 }
  return { year: today.year, month: today.month + 1 }
}

export function isChristmasReminderDay(today) {
  return today.month === 12 && CHRISTMAS_REMINDER_DAYS.includes(today.day)
}

export function daysBetween(fromIso, toIsoDate) {
  const from = parseIso(fromIso)
  const to = parseIso(toIsoDate)
  const utc = (parts) => Date.UTC(parts.year, parts.month - 1, parts.day)
  return Math.round((utc(to) - utc(from)) / 86400000)
}
