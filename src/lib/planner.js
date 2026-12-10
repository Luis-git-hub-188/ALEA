import {
  christmasDate,
  compareDates,
  daysBetween,
  nextBirthday,
  nextChristmasYear,
  parseIso
} from './dates.js'
import { formatDate, relativeDay } from './format.js'

export function activeIdeas(ideas) {
  return ideas.filter((idea) => !idea.archived_at)
}

export function christmasIsRelevant({ today, recipients, ideas }) {
  const year = nextChristmasYear(today)
  const inSeason = today.month === 11 || today.month === 12
  const hasRecipients = recipients.some((row) => row.year === year)
  const hasIdeas = activeIdeas(ideas).some(
    (idea) => idea.occasion?.kind === 'christmas' && idea.target_year === year
  )
  return { relevant: inSeason || hasRecipients || hasIdeas, year }
}

function taskDue(task, today) {
  return task.status === 'open' && task.due_date && task.due_date <= today.iso
}

export function buildHomeModel(
  { people, ideas, gifts, recipients, occasions },
  today
) {
  const currentIdeas = activeIdeas(ideas)
  const dueTasks = currentIdeas
    .flatMap((idea) =>
      (idea.tasks || [])
        .filter((task) => taskDue(task, today))
        .map((task) => ({
          task,
          idea,
          person: idea.person,
          date: task.due_date,
          label: task.body,
          detail: `${idea.person?.name || 'Person'} · ${idea.title}`,
          href: `#/personen/${idea.person_id}`
        }))
    )
    .sort((a, b) => a.date.localeCompare(b.date))

  const birthdays = people
    .filter((person) => person.birth_date)
    .map((person) => {
      const next = nextBirthday(person.birth_date, today)
      const personIdeas = currentIdeas.filter(
        (idea) => idea.person_id === person.id
      )
      return {
        person,
        date: next.iso,
        days: daysBetween(today.iso, next.iso),
        ideas: personIdeas,
        label: person.name,
        detail: `${formatDate(next.iso)} · ${relativeDay(next.iso, today.iso)}`,
        href: `#/personen/${person.id}`
      }
    })
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.person.name.localeCompare(b.person.name, 'de')
    )

  const christmas = christmasIsRelevant({ today, recipients, ideas })
  let christmasBlock = null
  if (christmas.relevant) {
    const date = christmasDate(christmas.year)
    const marked = new Set(
      recipients
        .filter((row) => row.year === christmas.year)
        .map((row) => row.person_id)
    )
    const rows = people
      .filter((person) => marked.has(person.id))
      .map((person) => ({
        person,
        lines: christmasLines(person, currentIdeas, gifts, christmas.year)
      }))
    christmasBlock = {
      year: christmas.year,
      date: date.iso,
      rows,
      label: `Weihnachten ${christmas.year}`,
      detail: rows.length
        ? `${rows.length} vorgemerkte Personen`
        : 'Noch niemand vorgemerkt',
      href: '#/anlaesse'
    }
  }

  const sections = []
  if (dueTasks.length) sections.push({ key: 'tasks', date: dueTasks[0].date })
  else sections.push({ key: 'tasks', date: '9999-12-31' })
  if (birthdays.length)
    sections.push({ key: 'birthdays', date: birthdays[0].date })
  if (christmasBlock)
    sections.push({ key: 'christmas', date: christmasBlock.date })
  sections.sort((a, b) => a.date.localeCompare(b.date))

  const candidates = [
    ...dueTasks.map((item) => ({ ...item, kind: 'task', title: item.label })),
    ...birthdays
      .slice(0, 1)
      .map((item) => ({
        ...item,
        kind: 'birthday',
        title: `Geburtstag von ${item.person.name}`
      })),
    ...(christmasBlock
      ? [{ ...christmasBlock, kind: 'christmas', title: christmasBlock.label }]
      : [])
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)))

  return {
    dueTasks,
    birthdays: birthdays.slice(0, 5),
    christmas: christmasBlock,
    sections: sections.map((section) => section.key),
    nextItem: candidates[0] || null,
    occasions
  }
}

function christmasLines(person, ideas, gifts, year) {
  const personIdeas = ideas.filter(
    (idea) =>
      idea.person_id === person.id &&
      idea.occasion?.kind === 'christmas' &&
      idea.target_year === year
  )
  const personGifts = gifts.filter(
    (gift) =>
      gift.person_id === person.id &&
      gift.occasion?.kind === 'christmas' &&
      parseIso(gift.gift_date)?.year === year
  )
  const lines = []
  for (const gift of personGifts)
    lines.push({ text: gift.title, status: 'Verschenkt' })
  for (const idea of personIdeas) {
    lines.push({
      text: idea.title,
      status: idea.procurement_status === 'acquired' ? 'Besorgt' : 'Offen',
      tasks: (idea.tasks || [])
        .filter((task) => task.status === 'open')
        .map((task) => task.body)
    })
  }
  if (!lines.length) lines.push({ text: 'Noch keine Idee', status: '' })
  return lines
}

export function compareIso(a, b) {
  return compareDates(parseIso(a), parseIso(b))
}
