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

export function occasionIdeaText(ideas) {
  const titles = (ideas || []).map((idea) => idea.title).filter(Boolean)
  if (!titles.length) return 'Noch keine Geschenkidee'
  if (titles.length <= 3) return titles.join(' · ')
  return `${titles.length} Ideen, darunter ${titles.slice(0, 2).join(' · ')}`
}

export function isPersonLinkedToCustomOccasion(
  personId,
  occasion,
  ideas,
  occasionPeople = []
) {
  if (!occasion || occasion.kind !== 'custom') return false
  if (
    occasionPeople.some(
      (row) => row.occasion_id === occasion.id && row.person_id === personId
    )
  ) {
    return true
  }
  return activeIdeas(ideas).some(
    (idea) => idea.person_id === personId && idea.occasion_id === occasion.id
  )
}

export function nextPersonTerm(
  person,
  { ideas, recipients = [], occasions = [], occasionPeople = [] },
  today
) {
  const candidates = []
  const birthday = person.birth_date ? nextBirthday(person.birth_date, today) : null
  if (birthday) {
    candidates.push({ name: 'Geburtstag', date: birthday.iso })
  }
  for (const row of recipients) {
    if (row.person_id !== person.id) continue
    const date = christmasDate(row.year)
    if (date.iso < today.iso) continue
    candidates.push({ name: 'Weihnachten', date: date.iso })
  }
  for (const occasion of occasions) {
    if (occasion.kind !== 'custom' || !occasion.occasion_date) continue
    if (occasion.occasion_date < today.iso) continue
    if (
      !isPersonLinkedToCustomOccasion(
        person.id,
        occasion,
        ideas,
        occasionPeople
      )
    ) {
      continue
    }
    candidates.push({ name: occasion.name, date: occasion.occasion_date })
  }
  candidates.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'de')
  )
  return candidates[0] || null
}

export function customOccasionBlocks({
  people,
  ideas,
  occasions,
  occasionPeople = []
}) {
  const peopleById = new Map(people.map((person) => [person.id, person]))
  const blocks = []
  for (const occasion of occasions || []) {
    if (occasion.kind !== 'custom') continue
    const ideaRows = ideas.filter((idea) => idea.occasion_id === occasion.id)
    const manualIds = occasionPeople
      .filter((row) => row.occasion_id === occasion.id)
      .map((row) => row.person_id)
    const personIds = [
      ...new Set([...ideaRows.map((idea) => idea.person_id), ...manualIds])
    ]
    const rows = personIds
      .map((id) => peopleById.get(id))
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
      .map((person) => {
        const personIdeas = ideaRows.filter(
          (idea) => idea.person_id === person.id
        )
        return {
          person,
          ideas: personIdeas,
          summary: occasionIdeaText(personIdeas)
        }
      })
    if (!rows.length) continue
    blocks.push({
      id: occasion.id,
      name: occasion.name,
      date: occasion.occasion_date || '',
      rows
    })
  }
  blocks.sort((a, b) => {
    if (a.date && b.date)
      return a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'de')
    if (a.date) return -1
    if (b.date) return 1
    return a.name.localeCompare(b.name, 'de')
  })
  return blocks
}

export function buildHomeModel(
  { people, ideas, gifts, recipients, occasions, occasionPeople = [] },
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
        (idea) =>
          idea.person_id === person.id && idea.occasion?.kind === 'birthday'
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

  const customOccasions = customOccasionBlocks({
    people,
    ideas: currentIdeas,
    occasions,
    occasionPeople
  })
  const upcomingOccasionDates = customOccasions
    .map((block) => block.date)
    .filter((date) => date && date >= today.iso)
    .sort()

  const sections = []
  if (dueTasks.length) sections.push({ key: 'tasks', date: dueTasks[0].date })
  else sections.push({ key: 'tasks', date: '9999-12-31' })
  if (birthdays.length)
    sections.push({ key: 'birthdays', date: birthdays[0].date })
  if (christmasBlock)
    sections.push({ key: 'christmas', date: christmasBlock.date })
  if (customOccasions.length) {
    sections.push({
      key: 'occasions',
      date: upcomingOccasionDates[0] || '9999-12-30'
    })
  }
  sections.sort((a, b) => a.date.localeCompare(b.date))

  const candidates = [
    ...dueTasks.map((item) => ({ ...item, kind: 'task', title: item.label })),
    ...birthdays.slice(0, 1).map((item) => ({
      ...item,
      kind: 'birthday',
      title: `Geburtstag von ${item.person.name}`
    })),
    ...(christmasBlock
      ? [{ ...christmasBlock, kind: 'christmas', title: christmasBlock.label }]
      : []),
    ...customOccasions
      .filter((block) => block.date && block.date >= today.iso)
      .map((block) => ({
        kind: 'occasion',
        title: block.name,
        date: block.date,
        detail: `${formatDate(block.date)} · ${relativeDay(block.date, today.iso)} · ${block.rows
          .map((row) => row.person.name)
          .join(', ')}`,
        href:
          block.rows.length === 1
            ? `#/personen/${block.rows[0].person.id}`
            : '#/anlaesse'
      }))
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)))

  return {
    dueTasks,
    birthdays: birthdays.slice(0, 5),
    christmas: christmasBlock,
    customOccasions,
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
