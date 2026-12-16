import { activeIdeas } from '../lib/planner.js'
import { loadWorkspace } from '../data/api.js'
import { button, el, replace, routeLink } from '../ui/dom.js'
import { emptyState } from '../ui/feedback.js'
import { createIdeaForm } from '../ui/idea-form.js'
import { ideaCard } from '../ui/idea-card.js'
import { openShareDialog } from '../ui/share-dialog.js'

export function renderIdeas(outlet, initial, { focusForm = false } = {}) {
  let workspace = initial
  const filters = { person: '', occasion: '', status: '' }
  const person = el('select', { id: 'filter-person' })
  const occasion = el('select', { id: 'filter-occasion' })
  const status = el('select', { id: 'filter-status' })
  const list = el('div', { class: 'stack' })
  let formApi = null

  function options(select, rows, label) {
    select.replaceChildren(el('option', { value: '' }, [label]))
    for (const row of rows)
      select.append(el('option', { value: row.id }, [row.name]))
  }

  function paintFilters() {
    const personValue = filters.person
    const occasionValue = filters.occasion
    options(person, workspace.people, 'Alle Personen')
    options(occasion, workspace.occasions, 'Alle Anlässe')
    person.value = personValue
    occasion.value = occasionValue
  }

  status.append(
    el('option', { value: '' }, ['Alle Status']),
    el('option', { value: 'open' }, ['Offen']),
    el('option', { value: 'acquired' }, ['Besorgt'])
  )

  function paintList() {
    let ideas = activeIdeas(workspace.ideas)
    if (filters.person)
      ideas = ideas.filter((idea) => idea.person_id === filters.person)
    if (filters.occasion)
      ideas = ideas.filter((idea) => idea.occasion_id === filters.occasion)
    if (filters.status)
      ideas = ideas.filter((idea) => idea.procurement_status === filters.status)
    if (!workspace.people.length) {
      replace(
        list,
        emptyState(
          'Lege zuerst eine Person an.',
          routeLink('/personen?neu=1', 'Erste Person hinzufügen', {
            class: 'btn'
          })
        )
      )
      return
    }
    replace(
      list,
      ideas.length
        ? ideas.map((idea) =>
            ideaCard(idea, {
              people: workspace.people,
              occasions: workspace.occasions,
              urls: workspace.urls,
              showPerson: true,
              onChange: reload
            })
          )
        : emptyState(
            workspace.ideas.some((idea) => !idea.archived_at)
              ? 'Keine Idee passt zu diesem Filter.'
              : 'Noch keine Ideen.'
          )
    )
  }

  async function reload() {
    const previousPeople = workspace.people.length
    workspace = await loadWorkspace()
    if (workspace.people.length !== previousPeople) {
      formApi = null
      outlet.querySelector('.form-slot')?.remove()
      mountForm()
    }
    paintFilters()
    paintList()
  }

  function mountForm() {
    if (!workspace.people.length) return
    const slot = el('div', { class: 'form-slot' })
    formApi = createIdeaForm({
      people: workspace.people,
      occasions: workspace.occasions,
      onSaved: reload,
      onPartial: reload
    })
    slot.append(formApi.element)
    list.before(slot)
  }

  outlet.append(
    el('div', { class: 'page-head' }, [
      el('div', {}, [
        el('h1', {}, ['Ideen']),
        el('p', { class: 'lede' }, [
          'Aktive Ideen filtern, Aufgaben abhaken oder in die Historie übernehmen.'
        ])
      ]),
      button('Ideen teilen', {
        class: 'btn btn-secondary',
        onClick: () =>
          openShareDialog({ people: workspace.people, ideas: workspace.ideas })
      })
    ]),
    el('div', { class: 'filters' }, [
      el('label', { class: 'field' }, ['Person', person]),
      el('label', { class: 'field' }, ['Anlass', occasion]),
      el('label', { class: 'field' }, ['Status', status])
    ]),
    list
  )
  for (const select of [person, occasion, status]) {
    select.addEventListener('change', () => {
      filters.person = person.value
      filters.occasion = occasion.value
      filters.status = status.value
      paintList()
    })
  }
  paintFilters()
  mountForm()
  paintList()
  if (focusForm) formApi?.focus()
}
