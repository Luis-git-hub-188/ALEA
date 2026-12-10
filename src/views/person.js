import { berlinToday, nextChristmasYear } from '../lib/dates.js'
import { birthdayLabel, formatDate } from '../lib/format.js'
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
import { button, el, routeLink } from '../ui/dom.js'
import { confirmDialog, emptyState, showToast } from '../ui/feedback.js'
import { openGiftDialog, openPersonDialog } from '../ui/dialogs.js'
import { createIdeaForm } from '../ui/idea-form.js'
import { ideaCard } from '../ui/idea-card.js'
import { openShareDialog } from '../ui/share-dialog.js'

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
  const giftsSlot = el('div', { class: 'stack' })
  const suggestionsSlot = el('div', { class: 'stack' })
  let formApi = null

  const header = el('div', { class: 'page-head' })
  outlet.append(
    header,
    el('div', { class: 'split' }, [
      el('section', { class: 'stack' }, [
        el('h2', {}, ['Geschenkideen']),
        suggestionsSlot,
        ideasSlot
      ]),
      el('section', { class: 'stack' }, [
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
    header.replaceChildren(
      el('div', {}, [
        el('p', { class: 'eyebrow' }, [routeLink('/personen', 'Personen')]),
        el('h1', {}, [current.name]),
        el('p', { class: 'meta' }, [birthdayLabel(current, today)]),
        current.interests ? el('p', {}, [current.interests]) : null,
        current.notes ? el('p', { class: 'note' }, [current.notes]) : null
      ]),
      el('div', { class: 'row-actions' }, [
        button('Bearbeiten', {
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
          onClick: () =>
            openShareDialog({
              people: workspace.people,
              ideas: workspace.ideas,
              presetPersonId: personId
            })
        }),
        button('Löschen', {
          class: 'btn btn-danger',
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
      ]),
      el('label', { class: 'check' }, [
        box,
        el('span', {}, [`Für Weihnachten ${year} vormerken`])
      ])
    )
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
    suggestionsSlot.replaceChildren(
      el('div', { class: 'suggestion-head' }, [
        el('h3', {}, ['Neue Ideen']),
        el('label', { class: 'field inline-field' }, ['Vorschläge für', select])
      ]),
      list
    )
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
    ideasSlot.replaceChildren(
      nodes.length ? nodes : emptyState('Noch keine Idee für diese Person.')
    )
  }

  function paintGifts() {
    const gifts = workspace.gifts
      .filter((gift) => gift.person_id === personId)
      .slice()
      .sort((a, b) => String(b.gift_date).localeCompare(String(a.gift_date)))
    giftsSlot.replaceChildren(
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
              el('li', { class: 'card stack' }, [
                el('h3', {}, [gift.title]),
                el('p', { class: 'chip' }, [gift.occasion?.name || 'Anlass']),
                el('p', { class: 'meta' }, [formatDate(gift.gift_date)]),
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
                  class: 'btn btn-danger',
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
    )
  }

  function mountForm() {
    const holder = el('div')
    formApi = createIdeaForm({
      people: workspace.people,
      occasions: workspace.occasions,
      preset: { personId },
      onSaved: reload,
      onPartial: reload
    })
    holder.append(formApi.element)
    ideasSlot.before(holder)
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
