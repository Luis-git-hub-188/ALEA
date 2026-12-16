import { berlinToday } from '../lib/dates.js'
import { birthdayLabel, formatDate, normalizeText, planningHint } from '../lib/format.js'
import { activeIdeas, nextPersonTerm } from '../lib/planner.js'
import {
  createPerson,
  deletePerson,
  explain,
  loadWorkspace,
  updatePerson
} from '../data/api.js'
import { button, el, routeLink } from '../ui/dom.js'
import { confirmDialog, emptyState, showToast } from '../ui/feedback.js'
import { openPersonDialog } from '../ui/dialogs.js'

export function renderPeople(outlet, initial, { openNew = false } = {}) {
  let workspace = initial
  const search = el('input', {
    id: 'people-search',
    type: 'search',
    placeholder: 'Name'
  })
  const list = el('div', { class: 'stack' })
  outlet.append(
    el('div', { class: 'page-head' }, [
      el('div', {}, [
        el('h1', {}, ['Personen']),
        el('p', { class: 'lede' }, [
          'Namen, Geburtstage und was noch offen ist.'
        ])
      ]),
      button('Neue Person', { class: 'btn', onClick: () => openCreate() })
    ]),
    el('div', { class: 'field' }, [
      el('label', { for: 'people-search' }, ['Suche nach Namen']),
      search
    ]),
    list
  )
  search.addEventListener('input', paint)

  function openCreate() {
    openPersonDialog({
      onSubmit: async (values) => {
        try {
          await createPerson(values)
        } catch (error) {
          throw new Error(explain(error))
        }
        showToast('Person gespeichert.')
        await reload()
      }
    })
  }

  async function reload() {
    workspace = await loadWorkspace()
    paint()
  }

  function paint() {
    const query = normalizeText(search.value)
    const today = berlinToday()
    const people = workspace.people.filter(
      (person) => !query || normalizeText(person.name).includes(query)
    )
    list.replaceChildren()
    if (!workspace.people.length) {
      list.append(
        emptyState(
          'Noch keine Person. Lege die erste Person an, um Geschenke zu planen.',
          button('Erste Person hinzufügen', {
            class: 'btn',
            onClick: openCreate
          })
        )
      )
      return
    }
    if (!people.length) {
      list.append(emptyState('Keine Person mit diesem Namen.'))
      return
    }
    list.append(
      el(
        'ul',
        { class: 'card-list' },
        people.map((person) => {
          const count = activeIdeas(workspace.ideas).filter(
            (idea) => idea.person_id === person.id
          ).length
          const nextTerm = nextPersonTerm(person, workspace, today)
          return el('li', { class: 'card person-row' }, [
            el('div', {}, [
              routeLink(`/personen/${person.id}`, person.name, {
                class: 'person-name'
              }),
              el('p', { class: 'meta' }, [birthdayLabel(person, today)]),
              nextTerm
                ? el('p', { class: 'meta' }, [
                    `Nächster Termin · ${nextTerm.name} am ${formatDate(nextTerm.date)}`
                  ])
                : null,
              el('p', {}, [planningHint(count)])
            ]),
            el('div', { class: 'row-actions' }, [
              button('Bearbeiten', {
                onClick: () =>
                  openPersonDialog({
                    person,
                    onSubmit: async (values) => {
                      try {
                        await updatePerson(person.id, values)
                      } catch (error) {
                        throw new Error(explain(error))
                      }
                      await reload()
                    }
                  })
              }),
              button('Löschen', {
                class: 'btn btn-danger',
                onClick: async () => {
                  const ok = await confirmDialog({
                    title: 'Person löschen',
                    body: `${person.name} wird mit Ideen, Aufgaben und Geschenken gelöscht. Das lässt sich nicht rückgängig machen.`,
                    confirmLabel: 'Person löschen',
                    danger: true
                  })
                  if (!ok) return
                  try {
                    await deletePerson(person.id, workspace.ideas)
                    showToast('Person gelöscht.')
                    await reload()
                  } catch (error) {
                    showToast(explain(error))
                  }
                }
              })
            ])
          ])
        })
      )
    )
  }

  paint()
  if (openNew) openCreate()
}
