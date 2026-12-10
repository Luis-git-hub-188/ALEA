import { formatDate } from '../lib/format.js'
import { publicAppUrl } from '../lib/config.js'
import { createShare, explain } from '../data/api.js'
import { button, el } from './dom.js'
import { openShareResult } from './dialogs.js'

export function openShareDialog({ people, ideas, presetPersonId }) {
  const dialog = el('dialog', { class: 'modal share-dialog' })
  const selectedPeople = new Set(presetPersonId ? [presetPersonId] : [])
  const selectedIdeas = new Set()
  const error = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: true
  })
  const peopleBox = el('fieldset', { class: 'stack' }, [
    el('legend', {}, ['Personen'])
  ])
  const ideasBox = el('fieldset', { class: 'stack' }, [
    el('legend', {}, ['Ideen'])
  ])
  const summary = el('div', { class: 'summary' })

  function activeForPeople() {
    return ideas.filter(
      (idea) => !idea.archived_at && selectedPeople.has(idea.person_id)
    )
  }

  function render() {
    peopleBox.replaceChildren(el('legend', {}, ['Personen']))
    for (const person of people) {
      const input = el('input', {
        type: 'checkbox',
        checked: selectedPeople.has(person.id)
      })
      input.addEventListener('change', () => {
        if (input.checked) selectedPeople.add(person.id)
        else {
          selectedPeople.delete(person.id)
          for (const idea of ideas) {
            if (idea.person_id === person.id) selectedIdeas.delete(idea.id)
          }
        }
        for (const idea of activeForPeople()) selectedIdeas.add(idea.id)
        render()
      })
      peopleBox.append(
        el('label', { class: 'check' }, [input, el('span', {}, [person.name])])
      )
    }
    ideasBox.replaceChildren(el('legend', {}, ['Ideen in der Freigabe']))
    const available = activeForPeople()
    if (!available.length) {
      ideasBox.append(
        el('p', { class: 'field-hint' }, [
          'Für die Auswahl gibt es keine aktiven Ideen.'
        ])
      )
    }
    for (const idea of available) {
      const input = el('input', {
        type: 'checkbox',
        checked: selectedIdeas.has(idea.id)
      })
      input.addEventListener('change', () => {
        if (input.checked) selectedIdeas.add(idea.id)
        else selectedIdeas.delete(idea.id)
        renderSummary()
      })
      ideasBox.append(
        el('label', { class: 'check' }, [
          input,
          el('span', {}, [`${idea.person?.name || ''} – ${idea.title}`])
        ])
      )
    }
    renderSummary()
  }

  function renderSummary() {
    const chosen = ideas.filter(
      (idea) =>
        selectedIdeas.has(idea.id) &&
        selectedPeople.has(idea.person_id) &&
        !idea.archived_at
    )
    summary.replaceChildren(el('h3', {}, ['Das wird geteilt']))
    if (!chosen.length) {
      summary.append(el('p', {}, ['Noch keine Idee ausgewählt.']))
      return
    }
    const byPerson = new Map()
    for (const idea of chosen) {
      const name = idea.person?.name || 'Person'
      const list = byPerson.get(name) || []
      list.push(idea.title)
      byPerson.set(name, list)
    }
    for (const [name, titles] of byPerson) {
      summary.append(el('p', {}, [`${name}: ${titles.join(', ')}`]))
    }
  }

  for (const idea of ideas) {
    if (!idea.archived_at && selectedPeople.has(idea.person_id))
      selectedIdeas.add(idea.id)
  }
  render()

  const submit = el('button', { class: 'btn', type: 'submit' }, [
    'Link erstellen'
  ])
  const form = el('form', { class: 'stack', novalidate: true }, [
    el('h2', {}, ['Ideen teilen']),
    el('p', {}, [
      'Der Link zeigt nur die hier ausgewählten aktiven Ideen und gilt sieben Tage.'
    ]),
    peopleBox,
    ideasBox,
    summary,
    error,
    el('div', { class: 'row-actions' }, [
      button('Abbrechen', { onClick: () => dialog.close() }),
      submit
    ])
  ])
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const ids = ideas
      .filter(
        (idea) =>
          selectedIdeas.has(idea.id) &&
          selectedPeople.has(idea.person_id) &&
          !idea.archived_at
      )
      .map((idea) => idea.id)
    if (!ids.length) {
      error.hidden = false
      error.textContent = 'Bitte mindestens eine Idee auswählen.'
      return
    }
    submit.disabled = true
    submit.textContent = 'Wird erstellt …'
    try {
      const { token, share } = await createShare(ids)
      const url = new URL(publicAppUrl())
      url.hash = `/geteilt/${token}`
      dialog.close()
      openShareResult(url.href, formatDate(share.expires_at))
    } catch (caught) {
      error.hidden = false
      error.textContent = explain(caught)
      submit.disabled = false
      submit.textContent = 'Link erstellen'
    }
  })
  dialog.append(form)
  document.body.append(dialog)
  dialog.showModal()
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
}
