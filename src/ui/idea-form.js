import { nextChristmasYear, berlinToday } from '../lib/dates.js'
import { isSafeHttpUrl } from '../lib/format.js'
import { LIMITS } from '../lib/limits.js'
import {
  explain,
  imageMime,
  saveIdea,
  setChristmasRecipient,
  uploadIdeaImage
} from '../data/api.js'
import { button, el } from './dom.js'
import { fieldError, fieldHelp, setFieldError } from './feedback.js'

const DATE_HELP =
  'Das Datum steht an der Idee und zeigt, wann du sie umsetzen möchtest.'
const YEAR_HELP =
  'Die Idee wird in der Weihnachtsplanung dieses Jahres angezeigt.'
const RESERVE_HELP =
  'Die Person wird in der Weihnachtsplanung des gewählten Jahres aufgeführt.'

function labeledInput({
  id,
  label,
  required,
  type = 'text',
  value = '',
  maxLength,
  hint,
  help
}) {
  const input = el('input', {
    id,
    name: id,
    type,
    value,
    maxlength: maxLength || null,
    required: required || null,
    autocomplete: 'off'
  })
  return {
    input,
    field: el('div', { class: 'field' }, [
      el('div', { class: 'label-line' }, [
        el('label', { for: id }, [
          required ? `${label} (Pflichtfeld)` : label
        ]),
        help ? fieldHelp(label, help) : null
      ]),
      input,
      fieldError(id),
      hint ? el('p', { class: 'field-hint' }, [hint]) : null
    ])
  }
}

function labeledSelect({ id, label, required, options, value }) {
  const select = el('select', { id, name: id, required: required || null })
  for (const option of options)
    select.append(el('option', { value: option.value }, [option.label]))
  select.value = value || ''
  return {
    select,
    field: el('div', { class: 'field' }, [
      el('label', { for: id }, [required ? `${label} (Pflichtfeld)` : label]),
      select,
      fieldError(id)
    ])
  }
}

export function createIdeaForm({
  people,
  occasions,
  preset = {},
  onSaved,
  onPartial
}) {
  const today = berlinToday()
  const birthday = occasions.find((item) => item.kind === 'birthday')
  const state = {
    ideaId: null,
    catalogId: preset.catalogId || null,
    files: [],
    filling: false,
    saving: false
  }
  const person = labeledSelect({
    id: 'idea-person',
    label: 'Person',
    required: true,
    value: preset.personId || '',
    options: [
      { value: '', label: 'Bitte wählen' },
      ...people.map((item) => ({ value: item.id, label: item.name }))
    ]
  })
  const title = labeledInput({
    id: 'idea-title',
    label: 'Titel',
    required: true,
    value: preset.title || '',
    maxLength: LIMITS.title
  })
  const occasion = labeledSelect({
    id: 'idea-occasion',
    label: 'Anlass',
    required: true,
    value: preset.occasionId || birthday?.id || '',
    options: [
      { value: '', label: 'Bitte wählen' },
      ...occasions.map((item) => ({ value: item.id, label: item.name }))
    ]
  })
  const note = el(
    'textarea',
    {
      id: 'idea-note',
      name: 'note',
      maxlength: LIMITS.note,
      rows: '3'
    },
    [preset.note || '']
  )
  const link = labeledInput({
    id: 'idea-link',
    label: 'Link',
    type: 'url',
    maxLength: LIMITS.link,
    value: preset.link || ''
  })
  const planned = labeledInput({
    id: 'idea-date',
    label: 'Geplantes Datum',
    type: 'date',
    help: DATE_HELP
  })
  const year = labeledInput({
    id: 'idea-year',
    label: 'Weihnachtsjahr',
    type: 'number',
    value: String(nextChristmasYear(today)),
    help: YEAR_HELP
  })
  year.input.min = '2000'
  year.input.max = '2100'
  const christmasBox = el('input', {
    id: 'idea-christmas',
    type: 'checkbox',
    checked: true
  })
  const christmasText = el('span', {}, ['Für die Weihnachtsplanung vormerken'])
  const christmasLabel = el(
    'label',
    { class: 'check', for: 'idea-christmas' },
    [christmasBox, christmasText]
  )
  const christmasBoxWrap = el(
    'div',
    { class: 'christmas-extra stack', hidden: true },
    [
      year.field,
      el('div', { class: 'check-line' }, [
        christmasLabel,
        fieldHelp('Für die Weihnachtsplanung vormerken', RESERVE_HELP)
      ])
    ]
  )
  const fileInput = el('input', {
    id: 'idea-images',
    type: 'file',
    accept: 'image/jpeg,image/png,image/webp',
    multiple: true
  })
  const fileList = el('ul', { class: 'file-list' })
  const formError = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: true
  })
  const submit = el('button', { class: 'btn', type: 'submit' }, [
    'Idee speichern'
  ])

  function selectedOccasion() {
    return occasions.find((item) => item.id === occasion.select.value) || null
  }

  function syncChristmas() {
    const isChristmas = selectedOccasion()?.kind === 'christmas'
    christmasBoxWrap.hidden = !isChristmas
    const currentYear = year.input.value || String(nextChristmasYear(today))
    christmasText.textContent = `Für die Weihnachtsplanung ${currentYear} vormerken`
  }

  function renderFiles() {
    fileList.replaceChildren()
    if (!state.files.length) {
      fileList.hidden = true
      return
    }
    fileList.hidden = false
    for (const item of state.files) {
      fileList.append(
        el('li', {}, [
          el('span', {}, [
            item.file.name,
            item.error ? ` – ${item.error}` : ''
          ]),
          button('Entfernen', {
            onClick: () => {
              state.files = state.files.filter((entry) => entry !== item)
              renderFiles()
            }
          })
        ])
      )
    }
  }

  fileInput.addEventListener('change', () => {
    const next = []
    for (const file of fileInput.files || []) {
      const mime = imageMime(file)
      if (!mime) next.push({ file, error: 'Nur JPEG, PNG oder WebP.' })
      else if (file.size > LIMITS.imageBytes)
        next.push({ file, error: 'Höchstens 5 MB.' })
      else next.push({ file, error: '' })
    }
    const room =
      LIMITS.images - state.files.filter((item) => !item.error).length
    state.files = [...state.files, ...next].slice(0, LIMITS.images)
    if (next.length > room)
      setFieldError(fileInput, 'Höchstens drei Bilder je Idee.')
    else setFieldError(fileInput, '')
    fileInput.value = ''
    renderFiles()
  })

  title.input.addEventListener('input', () => {
    if (!state.filling) state.catalogId = null
  })
  occasion.select.addEventListener('change', syncChristmas)
  year.input.addEventListener('input', syncChristmas)

  const form = el('form', { class: 'card form-card stack', novalidate: true }, [
    el('h2', {}, ['Idee hinzufügen']),
    person.field,
    title.field,
    occasion.field,
    christmasBoxWrap,
    el('details', { class: 'extra-fields' }, [
      el('summary', {}, ['Weitere Angaben']),
      el('div', { class: 'stack' }, [
        el('div', { class: 'field' }, [
          el('label', { for: 'idea-note' }, ['Notiz']),
          note,
          fieldError('idea-note')
        ]),
        link.field,
        planned.field,
        el('div', { class: 'field' }, [
          el('label', { for: 'idea-images' }, ['Bilder']),
          fileInput,
          fieldError('idea-images'),
          el('p', { class: 'field-hint' }, [
            'Bis zu drei JPEG-, PNG- oder WebP-Dateien, jeweils höchstens 5 MB.'
          ])
        ]),
        fileList
      ])
    ]),
    formError,
    submit
  ])

  function values() {
    const current = selectedOccasion()
    return {
      person_id: person.select.value,
      occasion_id: occasion.select.value,
      title: title.input.value.trim(),
      note: note.value.trim(),
      link: link.input.value.trim(),
      planned_date: planned.input.value,
      target_year:
        current?.kind === 'christmas' ? Number(year.input.value) : null,
      catalog_id: state.catalogId
    }
  }

  function validate(current) {
    let valid = true
    const checks = [
      [person.select, current.person_id ? '' : 'Bitte eine Person wählen.'],
      [
        title.input,
        current.title
          ? current.title.length > LIMITS.title
            ? 'Der Titel ist zu lang.'
            : ''
          : 'Bitte einen Titel eingeben.'
      ],
      [occasion.select, current.occasion_id ? '' : 'Bitte einen Anlass wählen.']
    ]
    if (current.link && !isSafeHttpUrl(current.link))
      checks.push([
        link.input,
        'Der Link muss mit http:// oder https:// beginnen.'
      ])
    else checks.push([link.input, ''])
    if (
      selectedOccasion()?.kind === 'christmas' &&
      (!current.target_year || current.target_year < 2000)
    ) {
      checks.push([year.input, 'Bitte ein Zieljahr angeben.'])
    } else checks.push([year.input, ''])
    const brokenFile = state.files.find((item) => item.error)
    checks.push([fileInput, brokenFile ? brokenFile.error : ''])
    for (const [input, message] of checks) {
      setFieldError(input, message)
      if (message) valid = false
    }
    return valid
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (state.saving) return
    formError.hidden = true
    const current = values()
    if (!validate(current)) {
      form.querySelector('[aria-invalid="true"]')?.focus()
      return
    }
    state.saving = true
    submit.disabled = true
    submit.textContent = 'Wird gespeichert …'
    try {
      const saved = await saveIdea(current, state.ideaId)
      state.ideaId = saved.id
      if (selectedOccasion()?.kind === 'christmas' && christmasBox.checked) {
        await setChristmasRecipient(
          current.person_id,
          current.target_year,
          true
        )
      }
      const pending = [...state.files]
      state.files = []
      for (const item of pending) {
        try {
          await uploadIdeaImage(saved.id, item.file)
        } catch (error) {
          item.error = explain(error)
          state.files.push(item)
        }
      }
      renderFiles()
      if (state.files.length) {
        formError.hidden = false
        formError.textContent =
          'Die Idee ist gespeichert. Mindestens ein Bild konnte nicht hochgeladen werden. Die übrigen Angaben bleiben erhalten.'
        submit.textContent = 'Erneut speichern'
        await onPartial?.()
        return
      }
      state.ideaId = null
      state.catalogId = null
      title.input.value = ''
      note.value = ''
      link.input.value = ''
      planned.input.value = ''
      submit.textContent = 'Idee speichern'
      await onSaved?.()
    } catch (error) {
      formError.hidden = false
      formError.textContent = explain(error)
      submit.textContent = state.ideaId ? 'Erneut speichern' : 'Idee speichern'
    } finally {
      state.saving = false
      submit.disabled = false
    }
  })

  syncChristmas()
  renderFiles()

  return {
    element: form,
    prefill(data) {
      state.filling = true
      if (data.personId) person.select.value = data.personId
      title.input.value = data.title || ''
      note.value = data.note || ''
      if (data.occasionId) occasion.select.value = data.occasionId
      state.catalogId = data.catalogId || null
      if (data.note) form.querySelector('details').open = true
      syncChristmas()
      state.filling = false
      form.scrollIntoView({ block: 'nearest' })
      title.input.focus()
    },
    focus() {
      form.scrollIntoView({ block: 'start' })
      const target = person.select.value ? title.input : person.select
      target.focus({ preventScroll: true })
    }
  }
}
