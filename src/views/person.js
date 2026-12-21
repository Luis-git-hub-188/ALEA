import { berlinToday, nextBirthday, nextChristmasYear } from '../lib/dates.js'
import { formatDate, relativeDay } from '../lib/format.js'
import { suggestIdeas } from '../lib/catalog.js'
import { activeIdeas } from '../lib/planner.js'
import {
  createGift,
  deleteGift,
  deletePerson,
  explain,
  loadWorkspace,
  setChristmasRecipient,
  updatePerson
} from '../data/api.js'
import { navigate } from '../lib/router.js'
import { button, el, replace, routeLink } from '../ui/dom.js'
import {
  confirmDialog,
  emptyState,
  fieldHelp,
  showToast
} from '../ui/feedback.js'
import { openGiftDialog, openPersonDialog } from '../ui/dialogs.js'
import { createIdeaForm } from '../ui/idea-form.js'
import { ideaCard } from '../ui/idea-card.js'
import { openShareDialog } from '../ui/share-dialog.js'

function birthdayFacts(person, today) {
  if (!person.birth_date) {
    return el('p', { class: 'meta' }, ['Kein Geburtstag hinterlegt'])
  }
  const next = nextBirthday(person.birth_date, today)
  return el('dl', { class: 'fact-grid' }, [
    el('div', {}, [
      el('dt', {}, ['Geburtstag']),
      el('dd', {}, [formatDate(person.birth_date)])
    ]),
    el('div', {}, [
      el('dt', {}, ['Nächster Geburtstag']),
      el('dd', {}, [
        `${formatDate(next.iso)} · ${relativeDay(next.iso, today.iso)}`
      ])
    ])
  ])
}

export function renderPerson(outlet, initial, personId) {
  let workspace = initial
  const person = workspace.people.find((item) => item.id === personId)
  if (!person) {
    outlet.append(
      el('h1', {}, ['Person']),
      emptyState(
        'Diese Person wurde nicht gefunden.',
        routeLink('/personen', 'Zur Liste', { class: 'btn' })
      )
    )
    return
  }

  const ideasSlot = el('div', { class: 'stack' })
  const formSlot = el('div', { class: 'form-slot' })
  const giftsSlot = el('div', { class: 'stack' })
  const suggestionsSlot = el('section', { class: 'stack person-suggestions' })
  let formApi = null

  const header = el('div', { class: 'card person-hero' })
  outlet.append(
    header,
    el('div', { class: 'person-board' }, [
      el('section', { class: 'stack person-ideas' }, [
        el('div', { class: 'section-head' }, [
          el('h2', {}, ['Geschenkideen']),
          button('Idee hinzufügen', {
            class: 'btn',
            onClick: () => formApi?.focus()
          })
        ]),
        ideasSlot,
        formSlot
      ]),
      suggestionsSlot,
      el('section', { class: 'stack person-history' }, [
        el('h2', {}, ['Geschenkhistorie']),
        giftsSlot
      ])
    ])
  )

  function currentPerson() {
    return workspace.people.find((item) => item.id === personId)
  }

  function paintHeader() {
    const current = currentPerson()
    const today = berlinToday()
    const year = nextChristmasYear(today)
    const marked = workspace.recipients.some(
      (row) => row.person_id === personId && row.year === year
    )
    const box = el('input', { type: 'checkbox', checked: marked })
    box.addEventListener('change', async () => {
      try {
        await setChristmasRecipient(personId, year, box.checked)
        showToast(
          box.checked ? 'Für Weihnachten vorgemerkt.' : 'Vormerkung entfernt.'
        )
        await reload()
      } catch (error) {
        box.checked = !box.checked
        showToast(explain(error))
      }
    })
    replace(header, [
      el('div', { class: 'person-identity' }, [
        el('p', { class: 'eyebrow' }, [routeLink('/personen', 'Personen')]),
        el('h1', {}, [current.name]),
        birthdayFacts(current, today),
        el('div', { class: 'person-mark' }, [
          el('div', { class: 'check-line' }, [
            el('label', { class: 'check' }, [
              box,
              el('span', {}, [`Für Weihnachten ${year} vormerken`])
            ]),
            fieldHelp(
              'Für die Weihnachtsplanung vormerken',
              'Die Person wird in der Weihnachtsplanung dieses Jahres aufgeführt.'
            )
          ])
        ]),
        current.interests ? el('p', {}, [current.interests]) : null,
        current.notes ? el('p', { class: 'note' }, [current.notes]) : null
      ]),
      el('div', { class: 'person-toolbar' }, [
        el('div', { class: 'row-actions' }, [
          button('Bearbeiten', {
            class: 'btn btn-ghost',
            onClick: () =>
              openPersonDialog({
                person: current,
                onSubmit: async (values) => {
                  try {
                    await updatePerson(personId, values)
                  } catch (error) {
                    throw new Error(explain(error))
                  }
                  await reload()
                }
              })
          }),
          button('Ideen teilen', {
            class: 'btn btn-ghost',
            onClick: () =>
              openShareDialog({
                people: workspace.people,
                ideas: workspace.ideas,
                presetPersonId: personId
              })
          })
        ]),
        button('Löschen', {
          class: 'btn-danger-quiet',
          onClick: async () => {
            const ok = await confirmDialog({
              title: 'Person löschen',
              body: `${current.name} wird mit Ideen, Aufgaben und Geschenken gelöscht.`,
              confirmLabel: 'Person löschen',
              danger: true
            })
            if (!ok) return
            try {
              await deletePerson(personId, workspace.ideas)
              navigate('/personen')
            } catch (error) {
              showToast(explain(error))
            }
          }
        })
      ])
    ])
  }

  function paintSuggestions() {
    const current = currentPerson()
    const birthday = workspace.occasions.find(
      (item) => item.kind === 'birthday'
    )
    const christmas = workspace.occasions.find(
      (item) => item.kind === 'christmas'
    )
    const select = el('select', { id: 'suggestion-occasion' })
    const options = [
      birthday,
      christmas,
      ...workspace.occasions.filter((item) => item.kind === 'custom')
    ].filter(Boolean)
    for (const option of options)
      select.append(el('option', { value: option.id }, [option.name]))
    if (birthday) select.value = birthday.id
    const list = el('div', { class: 'suggestion-list' })
    function paintList() {
      const occasion = workspace.occasions.find(
        (item) => item.id === select.value
      )
      const entries = suggestIdeas({
        person: current,
        ideas: workspace.ideas,
        gifts: workspace.gifts,
        occasion
      })

list.replaceChildren(
        ...entries.map((entry) =>
          el('article', { class: 'suggestion card' }, [
            el('h3', {}, [entry.title]),
            el('p', {}, [entry.description]),
            entry.reason
              ? el('p', { class: 'meta suggestion-reason' }, [entry.reason])
              : null,
            button('Idee übernehmen', {
              class: 'btn btn-secondary',
              onClick: () =>
                formApi?.prefill({
                  personId,
                  title: entry.title,
                  note: entry.description,
                  occasionId: occasion?.id,
                  catalogId: entry.id
                })
            })
          ])
        )
      )
          
      if (!entries.length)
        list.append(el('p', { class: 'meta' }, ['Keine weiteren Vorschläge.']))
    }
    select.addEventListener('change', paintList)
    replace(suggestionsSlot, [
      el('div', { class: 'suggestion-head' }, [
        el('h2', {}, ['Ideenvorschläge']),
        el('label', { class: 'field inline-field' }, ['Vorschläge für', select])
      ]),
      list
    ])
    paintList()
  }

  function paintIdeas() {
    const ideas = activeIdeas(workspace.ideas).filter(
      (idea) => idea.person_id === personId
    )
    const nodes = ideas.map((idea) =>
      ideaCard(idea, {
        people: workspace.people,
        occasions: workspace.occasions,
        urls: workspace.urls,
        showPerson: false,
        onChange: reload
      })
    )
    replace(
      ideasSlot,
      nodes.length ? nodes : emptyState('Noch keine Idee für diese Person.')
    )
  }

  function paintGifts() {
    const gifts = workspace.gifts
      .filter((gift) => gift.person_id === personId)
      .slice()
      .sort((a, b) => String(b.gift_date).localeCompare(String(a.gift_date)))
    replace(giftsSlot, [
      button('Geschenk eintragen', {
        class: 'btn',
        onClick: () =>
          openGiftDialog({
            title: 'Geschenk eintragen',
            people: [currentPerson()],
            occasions: workspace.occasions,
            preset: {
              personId,
              occasionId: workspace.occasions.find(
                (item) => item.kind === 'birthday'
              )?.id,
              date: berlinToday().iso
            },
            onSubmit: async (values) => {
              try {
                await createGift(values)
              } catch (error) {
                throw new Error(explain(error))
              }
              showToast('Geschenk eingetragen.')
              await reload()
            }
          })
      }),
      gifts.length
        ? el(
            'ul',
            { class: 'stack card-list' },
            gifts.map((gift) =>
              el('li', { class: 'card stack gift-card' }, [
                el('h3', {}, [gift.title]),
                el('dl', { class: 'fact-grid' }, [
                  el('div', {}, [
                    el('dt', {}, ['Anlass']),
                    el('dd', {}, [gift.occasion?.name || 'Kein Anlass'])
                  ]),
                  el('div', {}, [
                    el('dt', {}, ['Datum']),
                    el('dd', {}, [formatDate(gift.gift_date)])
                  ])
                ]),
                gift.note ? el('p', {}, [gift.note]) : null,
                gift.images?.length
                  ? el(
                      'div',
                      { class: 'thumb-row' },
                      gift.images.map((image) => {
                        const frame = el('div', { class: 'thumb-frame' })
                        const url = workspace.urls.get(image.storage_path)
                        if (url)
                          frame.append(el('img', { src: url, alt: gift.title }))
                        return frame
                      })
                    )
                  : null,
                button('Eintrag löschen', {
                  class: 'btn-danger-quiet',
                  onClick: async () => {
                    const ok = await confirmDialog({
                      title: 'Geschenk löschen',
                      body: `„${gift.title}“ wird aus der Historie entfernt.`,
                      confirmLabel: 'Eintrag löschen',
                      danger: true
                    })
                    if (!ok) return
                    try {
                      await deleteGift(gift.id)
                      await reload()
                    } catch (error) {
                      showToast(explain(error))
                    }
                  }
                })
              ])
            )
          )
        : emptyState('Noch kein Geschenk in der Historie.')
    ])
  }

  function mountForm() {
    formApi = createIdeaForm({
      people: workspace.people,
      occasions: workspace.occasions,
      preset: { personId },
      onSaved: reload,
      onPartial: reload
    })
    formSlot.append(formApi.element)
  }

  async function reload() {
    workspace = await loadWorkspace()
    paintHeader()
    paintSuggestions()
    paintIdeas()
    paintGifts()
  }

  paintHeader()
  paintSuggestions()
  mountForm()
  paintIdeas()
  paintGifts()
}
