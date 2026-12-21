import { berlinToday } from '../lib/dates.js'
import { isSafeHttpUrl } from '../lib/format.js'
import { LIMITS } from '../lib/limits.js'
import { button, el } from './dom.js'
import { fieldError, setFieldError } from './feedback.js'

function textField(id, label, required, value = '', type = 'text', maxLength) {
  const input = el('input', { id, type, value, maxlength: maxLength || null })
  return {
    input,
    node: el('div', { class: 'field' }, [
      el('label', { for: id }, [required ? `${label} (Pflichtfeld)` : label]),
      input,
      fieldError(id)
    ])
  }
}

function selectField(id, label, options, value) {
  const select = el('select', { id })
  for (const option of options)
    select.append(el('option', { value: option.value }, [option.label]))
  select.value = value || ''
  return {
    select,
    node: el('div', { class: 'field' }, [
      el('label', { for: id }, [`${label} (Pflichtfeld)`]),
      select,
      fieldError(id)
    ])
  }
}

export function openPersonDialog({ person, onSubmit }) {
  const dialog = el('dialog', { class: 'modal' })
  const name = textField(
    'person-name',
    'Name',
    true,
    person?.name || '',
    'text',
    LIMITS.personName
  )
  const birth = textField(
    'person-birth',
    'Geburtsdatum',
    false,
    person?.birth_date || '',
    'date'
  )
  const interests = textField(
    'person-interests',
    'Interessen',
    false,
    person?.interests || '',
    'text',
    LIMITS.interests
  )
  const notes = el(
    'textarea',
    { id: 'person-notes', maxlength: LIMITS.notes, rows: '4' },
    [person?.notes || '']
  )
  const error = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: true
  })
  const submit = el('button', { class: 'btn', type: 'submit' }, [
    person ? 'Speichern' : 'Person anlegen'
  ])
  const form = el('form', { class: 'stack', novalidate: true }, [
    el('h2', {}, [person ? 'Person bearbeiten' : 'Neue Person']),
    name.node,
    birth.node,
    interests.node,
    el('div', { class: 'field' }, [
      el('label', { for: 'person-notes' }, ['Notizen']),
      notes,
      fieldError('person-notes')
    ]),
    error,
    el('div', { class: 'row-actions' }, [
      button('Abbrechen', { onClick: () => dialog.close() }),
      submit
    ])
  ])
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const values = {
      name: name.input.value.trim(),
      birth_date: birth.input.value,
      interests: interests.input.value.trim(),
      notes: notes.value.trim()
    }
    setFieldError(name.input, values.name ? '' : 'Bitte einen Namen eingeben.')
    if (!values.name) {
      name.input.focus()
      return
    }
    submit.disabled = true
    submit.textContent = 'Wird gespeichert …'
    try {
      await onSubmit(values)
      dialog.close()
    } catch (caught) {
      error.hidden = false
      error.textContent = caught.message
      submit.disabled = false
      submit.textContent = person ? 'Speichern' : 'Person anlegen'
    }
  })
  dialog.append(form)
  document.body.append(dialog)
  dialog.showModal()
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  name.input.focus()
}

export function openGiftDialog({
  title,
  people,
  occasions,
  preset,
  onSubmit,
  confirmLabel = 'Als Geschenk eintragen',
  description = ''
}) {
  const dialog = el('dialog', { class: 'modal' })
  const person = selectField(
    'gift-person',
    'Person',
    people.map((item) => ({ value: item.id, label: item.name })),
    preset.personId
  )
  const occasion = selectField(
    'gift-occasion',
    'Anlass',
    occasions.map((item) => ({ value: item.id, label: item.name })),
    preset.occasionId
  )
  const date = textField(
    'gift-date',
    'Datum',
    true,
    preset.date || berlinToday().iso,
    'date'
  )
  date.input.max = berlinToday().iso
  const giftTitle = textField(
    'gift-title',
    'Titel',
    true,
    preset.title || '',
    'text',
    LIMITS.title
  )
  const note = el(
    'textarea',
    { id: 'gift-note', maxlength: LIMITS.note, rows: '3' },
    [preset.note || '']
  )
  const link = textField(
    'gift-link',
    'Link',
    false,
    preset.link || '',
    'url',
    LIMITS.link
  )
  const error = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: true
  })
  const submit = el('button', { class: 'btn', type: 'submit' }, [confirmLabel])
  const form = el('form', { class: 'stack', novalidate: true }, [
    el('h2', {}, [title]),
    description ? el('p', {}, [description]) : null,
    person.node,
    occasion.node,
    date.node,
    giftTitle.node,
    el('div', { class: 'field' }, [
      el('label', { for: 'gift-note' }, ['Notiz']),
      note
    ]),
    link.node,
    error,
    el('div', { class: 'row-actions' }, [
      button('Abbrechen', { onClick: () => dialog.close() }),
      submit
    ])
  ])
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const values = {
      person_id: person.select.value,
      occasion_id: occasion.select.value,
      gift_date: date.input.value,
      title: giftTitle.input.value.trim(),
      note: note.value.trim(),
      link: link.input.value.trim()
    }
    const problems = [
      [person.select, values.person_id ? '' : 'Bitte eine Person wählen.'],
      [occasion.select, values.occasion_id ? '' : 'Bitte einen Anlass wählen.'],
      [date.input, values.gift_date ? '' : 'Bitte ein Datum angeben.'],
      [giftTitle.input, values.title ? '' : 'Bitte einen Titel eingeben.'],
      [
        link.input,
        values.link && !isSafeHttpUrl(values.link)
          ? 'Der Link muss mit http:// oder https:// beginnen.'
          : ''
      ]
    ]
    let valid = true
    for (const [input, message] of problems) {
      setFieldError(input, message)
      if (message) valid = false
    }
    if (!valid) return
    submit.disabled = true
    submit.textContent = 'Wird gespeichert …'
    try {
      await onSubmit(values)
      dialog.close()
    } catch (caught) {
      error.hidden = false
      error.textContent = caught.message
      submit.disabled = false
      submit.textContent = confirmLabel
    }
  })
  dialog.append(form)
  document.body.append(dialog)
  dialog.showModal()
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
}

export function openShareResult(url, expiresAt) {
  const dialog = el('dialog', { class: 'modal' })
  const input = el('input', { class: 'share-url', readonly: true, value: url })
  const note = el('p', { class: 'field-hint', role: 'status' })
  const form = el('form', { method: 'dialog', class: 'stack' }, [
    el('h2', {}, ['Link erstellt']),
    el('p', {}, [
      `Der Link gilt bis ${expiresAt} und wird nur jetzt vollständig angezeigt.`
    ]),
    input,
    note,
    el('div', { class: 'row-actions' }, [
      button('Link kopieren', {
        onClick: async () => {
          try {
            await navigator.clipboard.writeText(url)
            note.textContent = 'Link kopiert.'
          } catch {
            input.focus()
            input.select()
            note.textContent = 'Bitte den Link manuell kopieren.'
          }
        }
      }),
      el('button', { class: 'btn', type: 'submit', value: 'close' }, [
        'Schließen'
      ])
    ])
  ])
  dialog.append(form)
  document.body.append(dialog)
  dialog.showModal()
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  input.focus()
  input.select()
}
