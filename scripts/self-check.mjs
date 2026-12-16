import assert from 'node:assert/strict'
import {
  birthdayFallsIn,
  birthdayReminderTarget,
  christmasDate,
  isChristmasReminderDay,
  nextBirthday,
  nextChristmasYear
} from '../src/lib/dates.js'
import { normalizeText } from '../src/lib/format.js'
import { suggestIdeas } from '../src/lib/catalog.js'
import { buildHomeModel, nextPersonTerm } from '../src/lib/planner.js'

const day = (iso) => {
  const [year, month, dayOfMonth] = iso.split('-').map(Number)
  return { year, month, day: dayOfMonth, iso }
}

assert.equal(nextBirthday('2000-02-29', day('2026-01-10')).iso, '2026-02-28')
assert.equal(nextBirthday('2000-02-29', day('2028-01-10')).iso, '2028-02-29')
assert.equal(nextBirthday('2000-02-29', day('2028-03-01')).iso, '2029-02-28')
assert.equal(nextBirthday('1990-12-10', day('2026-12-10')).iso, '2026-12-10')
assert.equal(nextBirthday('1990-12-09', day('2026-12-10')).iso, '2027-12-09')
assert.equal(nextChristmasYear(day('2026-12-24')), 2026)
assert.equal(nextChristmasYear(day('2026-12-25')), 2027)
assert.equal(christmasDate(2026).iso, '2026-12-24')
assert.deepEqual(birthdayReminderTarget(day('2026-12-01')), {
  year: 2027,
  month: 1
})
assert.deepEqual(birthdayReminderTarget(day('2026-01-01')), {
  year: 2026,
  month: 2
})
assert.equal(birthdayReminderTarget(day('2026-01-02')), null)
assert.equal(isChristmasReminderDay(day('2026-12-08')), true)
assert.equal(isChristmasReminderDay(day('2026-12-09')), false)
assert.equal(birthdayFallsIn('2000-02-29', 2027, 2), true)
assert.equal(normalizeText('Straße'), 'strasse')

const person = { id: 'person-1', interests: 'Garten und Kräuter', notes: '' }
const occasion = { id: 'occ-1', kind: 'birthday', name: 'Geburtstag' }
const first = suggestIdeas({ person, ideas: [], gifts: [], occasion })
const second = suggestIdeas({ person, ideas: [], gifts: [], occasion })
assert.deepEqual(
  first.map((entry) => entry.id),
  second.map((entry) => entry.id)
)
assert.ok(first.every((entry) => entry.themes.includes('garten')))

const blocked = suggestIdeas({
  person,
  ideas: [
    { person_id: person.id, title: first[0].title, catalog_id: first[0].id }
  ],
  gifts: [],
  occasion
})
assert.ok(blocked.every((entry) => entry.id !== first[0].id))

const general = suggestIdeas({
  person: { id: 'person-2', interests: '', notes: '' },
  ideas: [],
  gifts: [],
  occasion: { id: 'occ-2', kind: 'christmas', name: 'Weihnachten' }
})
assert.ok(
  general.every(
    (entry) =>
      entry.occasions.includes('christmas') || entry.occasions.includes('any')
  )
)

const home = buildHomeModel(
  {
    people: [
      {
        id: 'p',
        name: 'Ada',
        birth_date: '1990-12-20',
        interests: '',
        notes: ''
      }
    ],
    ideas: [],
    gifts: [],
    recipients: [{ person_id: 'p', year: 2026 }],
    occasions: []
  },
  day('2026-12-01')
)
assert.equal(home.sections[0], 'birthdays')
assert.equal(home.christmas.year, 2026)
assert.equal(home.birthdays[0].ideas.length, 0)

const taufe = { id: 'taufe', kind: 'custom', name: 'Taufe', occasion_date: '2026-12-20' }
const birthday = { id: 'geb', kind: 'birthday', name: 'Geburtstag' }
const ada = { id: 'ada', name: 'Testperson', birth_date: '1990-12-28' }
const taufeIdea = {
  id: 'idea-taufe',
  person_id: 'ada',
  occasion_id: 'taufe',
  occasion: taufe,
  title: 'Kette',
  archived_at: null,
  tasks: []
}
const withIdea = buildHomeModel(
  {
    people: [ada],
    ideas: [taufeIdea],
    gifts: [],
    recipients: [],
    occasions: [birthday, taufe],
    occasionPeople: []
  },
  day('2026-12-01')
)
assert.equal(withIdea.birthdays[0].ideas.length, 0)
assert.equal(withIdea.customOccasions.length, 1)
assert.equal(withIdea.customOccasions[0].rows.length, 1)
assert.equal(withIdea.customOccasions[0].rows[0].summary, 'Kette')
assert.equal(withIdea.nextItem.title, 'Taufe')

const manualOnly = buildHomeModel(
  {
    people: [ada],
    ideas: [],
    gifts: [],
    recipients: [],
    occasions: [birthday, { ...taufe, occasion_date: null }],
    occasionPeople: [{ occasion_id: 'taufe', person_id: 'ada' }]
  },
  day('2026-12-01')
)
assert.equal(manualOnly.customOccasions[0].rows[0].summary, 'Noch keine Geschenkidee')
assert.notEqual(manualOnly.nextItem?.title, 'Taufe')

const both = buildHomeModel(
  {
    people: [ada],
    ideas: [taufeIdea, { ...taufeIdea, id: 'idea-2', title: 'Buch' }],
    gifts: [],
    recipients: [],
    occasions: [birthday, taufe],
    occasionPeople: [{ occasion_id: 'taufe', person_id: 'ada' }]
  },
  day('2026-12-01')
)
assert.equal(both.customOccasions[0].rows.length, 1)
assert.equal(both.customOccasions[0].rows[0].summary, 'Kette · Buch')

const unassigned = buildHomeModel(
  {
    people: [ada],
    ideas: [],
    gifts: [],
    recipients: [],
    occasions: [taufe],
    occasionPeople: []
  },
  day('2026-12-01')
)
assert.equal(unassigned.customOccasions.length, 0)

const past = buildHomeModel(
  {
    people: [ada],
    ideas: [],
    gifts: [],
    recipients: [],
    occasions: [{ ...taufe, occasion_date: '2026-01-02' }],
    occasionPeople: [{ occasion_id: 'taufe', person_id: 'ada' }]
  },
  day('2026-12-01')
)
assert.equal(past.customOccasions.length, 1)
assert.notEqual(past.nextItem?.kind, 'occasion')

const onDec16 = day('2026-12-16')
const testPerson = {
  id: 'test',
  name: 'Testperson',
  birth_date: '1990-12-26'
}
const withChristmas = nextPersonTerm(
  testPerson,
  {
    ideas: [],
    recipients: [{ person_id: 'test', year: 2026 }],
    occasions: [],
    occasionPeople: []
  },
  onDec16
)
assert.deepEqual(withChristmas, { name: 'Weihnachten', date: '2026-12-24' })

const withoutChristmas = nextPersonTerm(
  testPerson,
  {
    ideas: [],
    recipients: [],
    occasions: [],
    occasionPeople: []
  },
  onDec16
)
assert.deepEqual(withoutChristmas, { name: 'Geburtstag', date: '2026-12-26' })

const noBirthday = nextPersonTerm(
  { id: 'test', name: 'Testperson', birth_date: null },
  {
    ideas: [],
    recipients: [],
    occasions: [
      { id: 'taufe', kind: 'custom', name: 'Taufe', occasion_date: '2026-12-20' }
    ],
    occasionPeople: [{ occasion_id: 'taufe', person_id: 'test' }]
  },
  onDec16
)
assert.deepEqual(noBirthday, { name: 'Taufe', date: '2026-12-20' })

const skipsPastAndUndated = nextPersonTerm(
  testPerson,
  {
    ideas: [
      {
        person_id: 'test',
        occasion_id: 'alt',
        archived_at: null
      }
    ],
    recipients: [{ person_id: 'test', year: 2025 }],
    occasions: [
      { id: 'alt', kind: 'custom', name: 'Alt', occasion_date: '2026-01-02' },
      { id: 'ohne', kind: 'custom', name: 'Ohne Datum', occasion_date: null }
    ],
    occasionPeople: [{ occasion_id: 'ohne', person_id: 'test' }]
  },
  onDec16
)
assert.deepEqual(skipsPastAndUndated, {
  name: 'Geburtstag',
  date: '2026-12-26'
})

console.log('self-check ok')
