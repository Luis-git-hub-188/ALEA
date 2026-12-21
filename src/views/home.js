import { berlinHour, berlinToday } from '../lib/dates.js'
import { formatDate, greeting, planningHint, relativeDay } from '../lib/format.js'
import { activeIdeas, buildHomeModel } from '../lib/planner.js'
import { append, el, routeLink } from '../ui/dom.js'
import { emptyState } from '../ui/feedback.js'

function taskList(tasks) {
  if (!tasks.length)
    return el('p', { class: 'meta' }, ['Keine fälligen Aufgaben.'])
  return el(
    'ul',
    { class: 'plain-list' },
    tasks.map((item) =>
      el('li', {}, [
        routeLink(item.href, item.label),
        el('span', { class: 'meta' }, [
          ` ${item.detail} · ${relativeDay(item.date, berlinToday().iso)}`
        ])
      ])
    )
  )
}

function birthdayList(items, today) {
  if (!items.length)
    return el('p', { class: 'meta' }, ['Keine Geburtstage hinterlegt.'])
  return el(
    'ul',
    { class: 'plain-list' },
    items.map((item) =>
      el('li', {}, [
        routeLink(`/personen/${item.person.id}`, item.person.name, {
          class: 'person-name'
        }),
        el('span', { class: 'meta' }, [` ${item.detail}`]),
        el('span', { class: 'meta' }, [
          ` ${planningHint(activeIdeas(item.ideas).length)}`
        ]),
        item.ideas.length
          ? null
          : el('span', { class: 'meta' }, [' Noch keine Idee zum Geburtstag.'])
      ])
    )
  )
}

function occasionBlock(blocks) {
  return el(
    'div',
    { class: 'stack' },
    blocks.map((block) =>
      el('article', { class: 'stack' }, [
        el('h3', {}, [block.name]),
        block.date
          ? el('p', { class: 'meta' }, [formatDate(block.date)])
          : null,
        el(
          'ul',
          { class: 'plain-list' },
          block.rows.map((row) =>
            el('li', {}, [
              routeLink(`/personen/${row.person.id}`, row.person.name, {
                class: 'person-name'
              }),
              el('span', { class: 'meta' }, [` ${row.summary}`])
            ])
          )
        )
      ])
    )
  )
}

function christmasBlock(model) {
  if (!model.rows.length) {
    return el('p', {}, [
      'Noch niemand ist für dieses Weihnachten vorgemerkt. Das geht unter Anlässe.'
    ])
  }
  return el(
    'ul',
    { class: 'plain-list' },
    model.rows.map((row) =>
      el('li', {}, [
        routeLink(`/personen/${row.person.id}`, row.person.name, {
          class: 'person-name'
        }),
        ...row.lines.map((line) =>
          el('span', { class: 'meta' }, [
            ` ${line.text}${line.status ? ` (${line.status})` : ''}`
          ])
        )
      ])
    )
  )
}

export function renderHome(outlet, workspace) {
  const today = berlinToday()
  const model = buildHomeModel(workspace, today)
  if (!workspace.people.length) {
    outlet.append(
      el('h1', {}, [greeting(berlinHour())]),
      emptyState(
        'Lege die erste Person an, um Geschenke zu planen.',
        routeLink('/personen?neu=1', 'Erste Person hinzufügen', {
          class: 'btn'
        })
      )
    )
    return
  }

  const blocks = {
    tasks: el('section', { class: 'card stack' }, [
      el('h2', {}, ['Fällige Aufgaben']),
      taskList(model.dueTasks)
    ]),
    birthdays: el('section', { class: 'card stack' }, [
      el('h2', {}, ['Nächste Geburtstage']),
      birthdayList(model.birthdays, today)
    ]),
    christmas: model.christmas
      ? el('section', { class: 'card card-accent stack' }, [
          el('h2', {}, [model.christmas.label]),
          el('p', { class: 'meta' }, [model.christmas.detail]),
          christmasBlock(model.christmas)
        ])
      : null,
    occasions: model.customOccasions.length
      ? el('section', { class: 'card stack' }, [
          el('h2', {}, ['Weitere Anlässe']),
          occasionBlock(model.customOccasions)
        ])
      : null
  }

  const next = model.nextItem
  append(outlet, [
    el('div', { class: 'page-head' }, [
      el('div', {}, [
        el('h1', {}, [greeting(berlinHour())]),
        el('p', { class: 'lede' }, [
          'Das sind die nächsten Termine und offenen Aufgaben.'
        ])
      ]),
      routeLink('/ideen?neu=1', 'Idee hinzufügen', { class: 'btn' })
    ]),
    next
      ? el('section', { class: 'card next-card stack' }, [
          el('p', { class: 'eyebrow' }, ['Als Nächstes']),
          el('h2', {}, [next.title]),
          el('p', {}, [next.detail]),
          routeLink(next.href.replace(/^#/, ''), 'Öffnen', {
            class: 'btn btn-secondary'
          })
        ])
      : null,
    ...model.sections.map((key) => blocks[key]).filter(Boolean)
  ])
}
