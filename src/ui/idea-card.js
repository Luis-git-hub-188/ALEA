import { berlinToday, nextChristmasYear } from '../lib/dates.js'
import { formatDate, isSafeHttpUrl, statusText } from '../lib/format.js'
import { LIMITS } from '../lib/limits.js'
import {
  convertIdeaToGift,
  createTask,
  deleteIdea,
  deleteTask,
  explain,
  imageMime,
  removeIdeaImage,
  updateIdeaFields,
  updateTask,
  uploadIdeaImage
} from '../data/api.js'
import { append, button, el } from './dom.js'
import { confirmDialog, fieldHelp, showToast } from './feedback.js'

const DATE_HELP =
  'Das Datum steht an der Idee und zeigt, wann du sie umsetzen möchtest.'
const YEAR_HELP =
  'Die Idee wird in der Weihnachtsplanung dieses Jahres angezeigt.'
import { openGiftDialog } from './dialogs.js'

function imageFrame(url, alt) {
  const frame = el('div', { class: 'thumb-frame' })
  if (url) frame.append(el('img', { src: url, alt }))
  else
    frame.append(el('span', { class: 'thumb-fallback' }, ['Bild wird geladen']))
  return frame
}

export function ideaCard(
  idea,
  { people, occasions, urls, showPerson, onChange }
) {
  const card = el('article', { class: 'card idea-card stack' })
  const error = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: true
  })

  function fail(caught) {
    error.hidden = false
    error.textContent = explain(caught)
  }

  async function run(action) {
    error.hidden = true
    try {
      await action()
      await onChange()
    } catch (caught) {
      fail(caught)
    }
  }

  const images = el(
    'div',
    { class: 'thumb-row' },
    (idea.images || []).map((image) =>
      el('figure', { class: 'thumb-wrap' }, [
        imageFrame(urls.get(image.storage_path), idea.title),
        button('Bild entfernen', {
          onClick: () => run(() => removeIdeaImage(image))
        })
      ])
    )
  )

  const tasks = el(
    'ul',
    { class: 'task-list' },
    (idea.tasks || []).map((task) =>
      el('li', { class: 'task-item' }, [
        el('div', { class: 'task-main' }, [
          el('p', { class: task.status === 'done' ? 'task-done' : 'task-name' }, [
            task.body
          ]),
          el('p', { class: 'meta' }, [
            [
              task.due_date ? `Fällig am ${formatDate(task.due_date)}` : '',
              statusText(task.status)
            ]
              .filter(Boolean)
              .join(' · ')
          ])
        ]),
        el('div', { class: 'task-actions' }, [
          button(task.status === 'done' ? 'Wieder öffnen' : 'Erledigen', {
            class: 'btn btn-secondary',
            onClick: () =>
              run(() =>
                updateTask(task.id, {
                  status: task.status === 'done' ? 'open' : 'done'
                })
              )
          }),
          button('Aufgabe löschen', {
            class: 'btn-danger-quiet',
            onClick: async () => {
              const ok = await confirmDialog({
                title: 'Aufgabe löschen',
                body: `„${task.body}“ wird gelöscht.`,
                confirmLabel: 'Aufgabe löschen',
                danger: true
              })
              if (ok) await run(() => deleteTask(task.id))
            }
          })
        ])
      ])
    )
  )

  const taskText = el('input', {
    id: `task-body-${idea.id}`,
    type: 'text',
    maxlength: LIMITS.task
  })
  const taskDate = el('input', {
    id: `task-date-${idea.id}`,
    type: 'date'
  })
  const taskForm = el('form', { class: 'task-form stack' }, [
    el('label', { class: 'field' }, [
      el('span', {}, ['Neue Aufgabe']),
      taskText
    ]),
    el('label', { class: 'field' }, [el('span', {}, ['Fällig am']), taskDate]),
    el('button', { class: 'btn btn-secondary', type: 'submit' }, [
      'Aufgabe hinzufügen'
    ])
  ])
  taskForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    const body = taskText.value.trim()
    if (!body) {
      fail(new Error('Bitte einen Aufgabentext eingeben.'))
      taskText.focus()
      return
    }
    await run(async () => {
      await createTask(idea.id, { body, due_date: taskDate.value })
      taskText.value = ''
      taskDate.value = ''
    })
  })

  const fileInput = el('input', {
    type: 'file',
    accept: 'image/jpeg,image/png,image/webp',
    'aria-label': 'Bild hinzufügen'
  })
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (!file) return
    if (!imageMime(file)) {
      fail(new Error('Nur JPEG, PNG oder WebP sind erlaubt.'))
      return
    }
    if (file.size > LIMITS.imageBytes) {
      fail(new Error('Bilder dürfen höchstens 5 MB groß sein.'))
      return
    }
    await run(() => uploadIdeaImage(idea.id, file))
  })

  const editTitle = el('input', {
    type: 'text',
    value: idea.title,
    maxlength: LIMITS.title
  })
  const editNote = el('textarea', { rows: '3', maxlength: LIMITS.note }, [
    idea.note || ''
  ])
  const editLink = el('input', {
    type: 'url',
    value: idea.link || '',
    maxlength: LIMITS.link
  })
  const editDate = el('input', {
    id: `edit-date-${idea.id}`,
    type: 'date',
    value: idea.planned_date || ''
  })
  const editOccasion = el('select')
  for (const item of occasions)
    editOccasion.append(el('option', { value: item.id }, [item.name]))
  editOccasion.value = idea.occasion_id
  const editYear = el('input', {
    id: `edit-year-${idea.id}`,
    type: 'number',
    min: '2000',
    max: '2100',
    value: String(idea.target_year || nextChristmasYear(berlinToday()))
  })
  const yearField = el('div', { class: 'field' }, [
    el('div', { class: 'label-line' }, [
      el('label', { for: editYear.id }, ['Weihnachtsjahr']),
      fieldHelp('Weihnachtsjahr', YEAR_HELP)
    ]),
    editYear
  ])
  function syncYearField() {
    const selected = occasions.find((item) => item.id === editOccasion.value)
    yearField.hidden = selected?.kind !== 'christmas'
  }
  editOccasion.addEventListener('change', syncYearField)
  syncYearField()
  const editForm = el('form', { class: 'stack' }, [
    el('label', { class: 'field' }, ['Titel (Pflichtfeld)', editTitle]),
    el('label', { class: 'field' }, ['Anlass (Pflichtfeld)', editOccasion]),
    el('label', { class: 'field' }, ['Notiz', editNote]),
    el('label', { class: 'field' }, ['Link', editLink]),
    el('div', { class: 'field' }, [
      el('div', { class: 'label-line' }, [
        el('label', { for: editDate.id }, ['Geplantes Datum']),
        fieldHelp('Geplantes Datum', DATE_HELP)
      ]),
      editDate
    ]),
    yearField,
    el('button', { class: 'btn btn-secondary', type: 'submit' }, [
      'Änderungen speichern'
    ])
  ])
  editForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    const title = editTitle.value.trim()
    const link = editLink.value.trim()
    if (!title) {
      fail(new Error('Bitte einen Titel eingeben.'))
      return
    }
    if (link && !isSafeHttpUrl(link)) {
      fail(new Error('Der Link muss mit http:// oder https:// beginnen.'))
      return
    }
    const selected = occasions.find((item) => item.id === editOccasion.value)
    await run(() =>
      updateIdeaFields(idea.id, {
        title,
        note: editNote.value.trim() || null,
        link: link || null,
        planned_date: editDate.value || null,
        occasion_id: editOccasion.value,
        target_year:
          selected?.kind === 'christmas' ? Number(editYear.value) : null
      })
    )
  })

  const editPanel = el('div', { class: 'idea-edit stack', hidden: true }, [
    editForm
  ])
  const editButton = button('Angaben bearbeiten', {
    class: 'btn btn-ghost',
    onClick: () => {
      const opening = editPanel.hidden
      editPanel.hidden = !opening
      editButton.textContent = opening ? 'Angaben schließen' : 'Angaben bearbeiten'
      if (opening) editTitle.focus()
    }
  })

  append(card, [
    el('header', { class: 'idea-head' }, [
      el('div', { class: 'idea-heading' }, [
        el('h3', { class: 'idea-title wrap' }, [idea.title]),
        showPerson && idea.person?.name
          ? el('p', { class: 'meta' }, [idea.person.name])
          : null
      ]),
      el('div', { class: 'idea-flags' }, [
        el('p', { class: 'chip' }, [idea.occasion?.name || 'Anlass']),
        el(
          'p',
          {
            class: `status-pill status-${idea.procurement_status || 'open'}`
          },
          [statusText(idea.procurement_status)]
        )
      ])
    ]),
    idea.planned_date
      ? el('p', { class: 'meta' }, [
          `Geplant am ${formatDate(idea.planned_date)}`
        ])
      : null,
    idea.target_year
      ? el('p', { class: 'meta' }, [`Weihnachten ${idea.target_year}`])
      : null,
    idea.note ? el('p', { class: 'note' }, [idea.note]) : null,
    idea.link && isSafeHttpUrl(idea.link)
      ? el(
          'a',
          {
            href: idea.link,
            target: '_blank',
            rel: 'noopener noreferrer',
            class: 'wrap'
          },
          [idea.link]
        )
      : null,
    images.childNodes.length ? images : null,
    el('section', { class: 'idea-section stack' }, [
      el('h4', {}, ['Aufgaben']),
      (idea.tasks || []).length
        ? tasks
        : el('p', { class: 'meta' }, ['Noch keine Aufgabe.']),
      taskForm
    ]),
    error,
    el('div', { class: 'idea-actions stack' }, [
      el('div', { class: 'row-actions' }, [
        button(
          idea.procurement_status === 'acquired'
            ? 'Wieder als offen markieren'
            : 'Als besorgt markieren',
          {
            class: 'btn',
            onClick: () =>
              run(() =>
                updateIdeaFields(idea.id, {
                  procurement_status:
                    idea.procurement_status === 'acquired' ? 'open' : 'acquired'
                })
              )
          }
        ),
        button('Als verschenkt markieren', {
          class: 'btn btn-secondary',
          onClick: () =>
            openGiftDialog({
              title: 'Als verschenkt markieren',
              confirmLabel: 'Als verschenkt markieren',
              description:
                'Aus der geplanten Idee wird ein Eintrag in der Geschenkhistorie.',
              people,
              occasions,
              preset: {
                personId: idea.person_id,
                occasionId: idea.occasion_id,
                title: idea.title,
                note: idea.note || '',
                link: idea.link || '',
                date: berlinToday().iso
              },
              onSubmit: async (values) => {
                try {
                  await convertIdeaToGift({ ...values, idea_id: idea.id })
                } catch (caught) {
                  throw new Error(explain(caught))
                }
                showToast('Die Idee steht als Geschenk in der Historie.')
                await onChange()
              }
            })
        })
      ]),
      el('div', { class: 'row-actions idea-actions-quiet' }, [
        (idea.images || []).length < LIMITS.images
          ? el('label', { class: 'btn btn-ghost file-btn' }, [
              'Bild hinzufügen',
              fileInput
            ])
          : null,
        editButton,
        button('Idee löschen', {
          class: 'btn-danger-quiet',
          onClick: async () => {
            const ok = await confirmDialog({
              title: 'Idee löschen',
              body: `„${idea.title}“ wird mit Aufgaben und Bildern gelöscht.`,
              confirmLabel: 'Idee löschen',
              danger: true
            })
            if (ok) await run(() => deleteIdea(idea))
          }
        })
      ])
    ]),
    editPanel
  ])
  return card
}
