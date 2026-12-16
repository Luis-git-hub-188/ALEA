import { berlinToday, nextChristmasYear } from '../lib/dates.js'
import { formatDate } from '../lib/format.js'
import { LIMITS } from '../lib/limits.js'
import {
  createOccasion,
  deleteOccasion,
  explain,
  loadWorkspace,
  saveOccasionPeople,
  setChristmasRecipient,
  updateOccasion
} from '../data/api.js'
import { button, el } from '../ui/dom.js'
import {
  confirmDialog,
  fieldError,
  setFieldError,
  showToast
} from '../ui/feedback.js'

export function renderOccasions(outlet, initial) {
  let workspace = initial
  const yearInput = el('input', {
    id: 'christmas-year',
    type: 'number',
    min: '2000',
    max: '2100',
    value: String(nextChristmasYear(berlinToday()))
  })
  const list = el('div', { class: 'stack' })
  const planner = el('div', { class: 'stack' })
  const name = el('input', {
    id: 'occasion-name',
    maxlength: LIMITS.occasionName
  })
  const date = el('input', { id: 'occasion-date', type: 'date' })
  const error = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: true
  })
  const form = el('form', { class: 'card stack', novalidate: true }, [
    el('h2', {}, ['Eigenen Anlass anlegen']),
    el('div', { class: 'field' }, [
      el('label', { for: 'occasion-name' }, ['Name (Pflichtfeld)']),
      name,
      fieldError('occasion-name')
    ]),
    el('div', { class: 'field' }, [
      el('label', { for: 'occasion-date' }, ['Datum']),
      date,
      el('p', { class: 'field-hint' }, [
        'Optional, zum Beispiel ein Jahrestag.'
      ])
    ]),
    error,
    el('button', { class: 'btn', type: 'submit' }, ['Anlass speichern'])
  ])
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const value = name.value.trim()
    setFieldError(name, value ? '' : 'Bitte einen Namen eingeben.')
    if (!value) return
    try {
      await createOccasion({ name: value, occasion_date: date.value })
      name.value = ''
      date.value = ''
      error.hidden = true
      showToast('Anlass gespeichert.')
      await reload()
    } catch (caught) {
      error.hidden = false
      error.textContent = explain(caught)
    }
  })

  outlet.append(
    el('h1', {}, ['Anlässe']),
    el('p', { class: 'lede' }, [
      'Geburtstag und Weihnachten bleiben fest. Eigene Anlässe kannst du ergänzen.'
    ]),
    el('section', { class: 'card card-accent stack' }, [
      el('h2', {}, ['Weihnachtsplanung']),
      el('div', { class: 'field' }, [
        el('label', { for: 'christmas-year' }, ['Jahr']),
        yearInput
      ]),
      planner
    ]),
    list,
    form
  )
  yearInput.addEventListener('change', paintPlanner)

  function usage(id) {
    return (
      workspace.ideas.filter((idea) => idea.occasion_id === id).length +
      workspace.gifts.filter((gift) => gift.occasion_id === id).length
    )
  }

  async function removeOccasion(occasion) {
    const count = usage(occasion.id)
    let replacement = null
    if (count) {
      const others = workspace.occasions.filter(
        (item) => item.id !== occasion.id
      )
      const select = el('select')
      for (const item of others)
        select.append(el('option', { value: item.id }, [item.name]))
      const dialog = el('dialog', { class: 'modal' })
      const confirmed = await new Promise((resolve) => {
        const choice = el('form', { class: 'stack', novalidate: true }, [
          el('h2', {}, ['Einträge umhängen']),
          el('p', {}, [
            `${count} Einträge nutzen „${occasion.name}“. Wähle einen anderen Anlass, bevor er gelöscht wird.`
          ]),
          el('label', { class: 'field' }, [
            'Neuer Anlass (Pflichtfeld)',
            select
          ]),
          el('div', { class: 'row-actions' }, [
            button('Abbrechen', {
              onClick: () => {
                dialog.close()
                resolve(false)
              }
            }),
            el('button', { class: 'btn', type: 'submit' }, [
              'Umhängen und löschen'
            ])
          ])
        ])
        choice.addEventListener('submit', (event) => {
          event.preventDefault()
          replacement = others.find((item) => item.id === select.value)
          dialog.close()
          resolve(Boolean(replacement))
        })
        dialog.append(choice)
        document.body.append(dialog)
        dialog.showModal()
        dialog.addEventListener('close', () => dialog.remove(), { once: true })
      })
      if (!confirmed) return
    } else {
      const ok = await confirmDialog({
        title: 'Anlass löschen',
        body: `„${occasion.name}“ wird gelöscht.`,
        confirmLabel: 'Anlass löschen',
        danger: true
      })
      if (!ok) return
    }
    try {
      await deleteOccasion(
        occasion,
        replacement
          ? {
              ...replacement,
              targetYear: nextChristmasYear(berlinToday())
            }
          : null
      )
      showToast('Anlass gelöscht.')
      await reload()
    } catch (caught) {
      showToast(explain(caught))
    }
  }

  function assignedIds(occasionId) {
    return new Set(
      (workspace.occasionPeople || [])
        .filter((row) => row.occasion_id === occasionId)
        .map((row) => row.person_id)
    )
  }

  function assignedNames(occasionId) {
    const names = [...assignedIds(occasionId)]
      .map(
        (personId) =>
          workspace.people.find((person) => person.id === personId)?.name
      )
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'de'))
    return names.length
      ? `Zugeordnet: ${names.join(', ')}`
      : 'Noch keiner Person zugeordnet'
  }

  function assignPeople(occasion) {
    const selected = new Set(assignedIds(occasion.id))
    const dialog = el('dialog', { class: 'modal' })
    const formError = el('p', {
      class: 'banner banner-error',
      hidden: true,
      role: 'alert'
    })
    const boxes = workspace.people.map((person) => {
      const input = el('input', {
        type: 'checkbox',
        checked: selected.has(person.id)
      })
      input.addEventListener('change', () => {
        if (input.checked) selected.add(person.id)
        else selected.delete(person.id)
      })
      return el('label', { class: 'check' }, [
        input,
        el('span', {}, [person.name])
      ])
    })
    const form = el('form', { class: 'stack', novalidate: true }, [
      el('h2', {}, ['Personen zuordnen']),
      el('p', {}, [
        `Wähle, für wen „${occasion.name}“ auf der Startseite erscheint. Das geht auch ohne Geschenkidee.`
      ]),
      el('p', { class: 'field-hint' }, [
        'Personen mit einer aktiven Idee zu diesem Anlass bleiben auf der Startseite sichtbar, auch wenn die Zuordnung hier entfernt wird.'
      ]),
      workspace.people.length
        ? el('div', { class: 'stack' }, boxes)
        : el('p', {}, ['Lege zuerst eine Person an.']),
      formError,
      el('div', { class: 'row-actions' }, [
        button('Abbrechen', { onClick: () => dialog.close() }),
        el('button', { class: 'btn', type: 'submit' }, ['Zuordnung speichern'])
      ])
    ])
    form.addEventListener('submit', async (event) => {
      event.preventDefault()
      try {
        await saveOccasionPeople(occasion.id, [...selected])
        dialog.close()
        showToast('Zuordnung gespeichert.')
        await reload()
      } catch (caught) {
        formError.hidden = false
        formError.textContent = explain(caught)
      }
    })
    dialog.append(form)
    document.body.append(dialog)
    dialog.showModal()
    dialog.addEventListener('close', () => dialog.remove(), { once: true })
  }

  function paintList() {
    list.replaceChildren(
      ...workspace.occasions.map((occasion) =>
        el('article', { class: 'card occasion-row' }, [
          el('div', {}, [
            el('h2', {}, [occasion.name]),
            el('p', { class: occasion.kind === 'custom' ? 'meta' : 'chip' }, [
              occasion.kind === 'birthday' || occasion.kind === 'christmas'
                ? 'Fester Anlass'
                : occasion.occasion_date
                  ? formatDate(occasion.occasion_date)
                  : 'Eigenes Datum'
            ]),
            occasion.kind === 'custom'
              ? el('p', { class: 'meta' }, [assignedNames(occasion.id)])
              : null
          ]),
          occasion.kind === 'custom'
            ? el('div', { class: 'row-actions' }, [
                button('Personen zuordnen', {
                  onClick: () => assignPeople(occasion)
                }),
                button('Bearbeiten', {
                  onClick: () => editOccasion(occasion)
                }),
                button('Löschen', {
                  class: 'btn btn-danger',
                  onClick: () => removeOccasion(occasion)
                })
              ])
            : null
        ])
      )
    )
  }

  function editOccasion(occasion) {
    const dialog = el('dialog', { class: 'modal' })
    const input = el('input', {
      value: occasion.name,
      maxlength: LIMITS.occasionName
    })
    const when = el('input', {
      type: 'date',
      value: occasion.occasion_date || ''
    })
    const formError = el('p', {
      class: 'banner banner-error',
      hidden: true,
      role: 'alert'
    })
    const edit = el('form', { class: 'stack' }, [
      el('h2', {}, ['Anlass bearbeiten']),
      el('label', { class: 'field' }, ['Name (Pflichtfeld)', input]),
      el('label', { class: 'field' }, ['Datum', when]),
      formError,
      el('div', { class: 'row-actions' }, [
        button('Abbrechen', { onClick: () => dialog.close() }),
        el('button', { class: 'btn', type: 'submit' }, ['Speichern'])
      ])
    ])
    edit.addEventListener('submit', async (event) => {
      event.preventDefault()
      try {
        await updateOccasion(occasion.id, {
          name: input.value.trim(),
          occasion_date: when.value
        })
        dialog.close()
        await reload()
      } catch (caught) {
        formError.hidden = false
        formError.textContent = explain(caught)
      }
    })
    dialog.append(edit)
    document.body.append(dialog)
    dialog.showModal()
    dialog.addEventListener('close', () => dialog.remove(), { once: true })
  }

  function paintPlanner() {
    const year = Number(yearInput.value)
    planner.replaceChildren(
      ...workspace.people.map((person) => {
        const marked = workspace.recipients.some(
          (row) => row.person_id === person.id && row.year === year
        )
        const box = el('input', { type: 'checkbox', checked: marked })
        box.addEventListener('change', async () => {
          try {
            await setChristmasRecipient(person.id, year, box.checked)
          } catch (caught) {
            box.checked = !box.checked
            showToast(explain(caught))
          }
        })
        return el('label', { class: 'check' }, [
          box,
          el('span', {}, [person.name])
        ])
      })
    )
    if (!workspace.people.length)
      planner.append(el('p', {}, ['Lege zuerst eine Person an.']))
  }

  async function reload() {
    workspace = await loadWorkspace()
    paintList()
    paintPlanner()
  }

  paintList()
  paintPlanner()
}
