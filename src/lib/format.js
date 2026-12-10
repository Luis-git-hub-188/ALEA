import { MONTHS, daysBetween, nextBirthday } from './dates.js'

export function normalizeText(value) {
  return String(value || '')
    .toLocaleLowerCase('de')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function tokenize(value) {
  return normalizeText(value)
    .split(' ')
    .filter((part) => part.length >= 3)
}

export function formatDate(iso) {
  if (!iso) return ''
  const value = String(iso)
  if (value.includes('T')) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    return new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(date)
  }
  const [year, month, day] = value.slice(0, 10).split('-')
  if (!year || !month || !day) return ''
  return `${day}.${month}.${year}`
}

export function formatMonth(month) {
  return MONTHS[month - 1] || ''
}

export function isSafeHttpUrl(value) {
  if (!value || /\s/.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function relativeDay(iso, todayIso) {
  const days = daysBetween(todayIso, iso)
  if (days === 0) return 'heute'
  if (days === 1) return 'morgen'
  if (days === -1) return 'gestern'
  if (days > 1) return `in ${days} Tagen`
  return `seit ${Math.abs(days)} Tagen überfällig`
}

export function birthdayLabel(person, today) {
  if (!person?.birth_date) return 'Kein Geburtstag hinterlegt'
  const next = nextBirthday(person.birth_date, today)
  return `Geburtstag ${formatDate(person.birth_date)}, nächster Termin ${formatDate(next.iso)}`
}

export function greeting(hour) {
  if (hour < 11) return 'Guten Morgen'
  if (hour < 18) return 'Guten Tag'
  return 'Guten Abend'
}

export function planningHint(count) {
  if (!count) return 'Nichts in Planung'
  if (count === 1) return '1 Idee in Planung'
  return `${count} Ideen in Planung`
}

export function statusText(value) {
  if (value === 'acquired') return 'Besorgt'
  if (value === 'done') return 'Erledigt'
  if (value === 'gifted') return 'Verschenkt'
  return 'Offen'
}
