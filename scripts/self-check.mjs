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
import { buildHomeModel } from '../src/lib/planner.js'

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

console.log('self-check ok')
