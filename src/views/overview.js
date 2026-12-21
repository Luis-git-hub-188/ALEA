import { exportGiftsHtml } from '../lib/html-export.js'
import { berlinToday } from '../lib/dates.js'
import {
  birthdayLabel,
  formatDate,
  isSafeHttpUrl,
  statusText
} from '../lib/format.js'
import { activeIdeas } from '../lib/planner.js'
import { el } from '../ui/dom.js'

function frames(images, urls, alt) {
  if (!images?.length) return null
  return el(
    'div',
    { class: 'thumb-row' },
    images.map((image) => {
      const frame = el('div', { class: 'thumb-frame' })
      const url = urls.get(image.storage_path)
      if (url) frame.append(el('img', { src: url, alt }))
      return frame
    })
  )
}

export function renderOverview(outlet, workspace) {
  const today = berlinToday()
  const exportBtn = el('button', { type: 'button' }, ['HTML exportieren'])
  exportBtn.addEventListener('click', () => exportGiftsHtml(workspace.gifts))

  outlet.append(
    el('h1', {}, ['Geschenkübersicht']),
    el('p', { class: 'lede' }, [
      'Alle eigenen Personen, aktiven Ideen und vergangenen Geschenke.'
    ]),
    exportBtn
  )
  if (!workspace.people.length) {
    outlet.append(el('p', {}, ['Noch keine Person angelegt.']))
    return
  }
  for (const person of workspace.people) {
    const ideas = activeIdeas(workspace.ideas).filter(
      (idea) => idea.person_id === person.id
    )
    const gifts = workspace.gifts.filter((gift) => gift.person_id === person.id)
    outlet.append(
      el('article', { class: 'card stack person-overview' }, [
        el('h2', {}, [person.name]),
        el('p', {}, [birthdayLabel(person, today)]),
        person.interests
          ? el('p', {}, [`Interessen: ${person.interests}`])
          : null,
        person.notes ? el('p', {}, [person.notes]) : null,
        el('h3', {}, ['Aktive Ideen']),
        ideas.length
          ? el(
              'ul',
              { class: 'stack' },
              ideas.map((idea) =>
                el('li', { class: 'overview-block' }, [
                  el('p', { class: 'idea-title' }, [idea.title]),
                  el('p', { class: 'chip' }, [idea.occasion?.name || 'Anlass']),
                  el('p', { class: 'status' }, [
                    statusText(idea.procurement_status)
                  ]),
                  idea.note ? el('p', {}, [idea.note]) : null,
                  idea.link && isSafeHttpUrl(idea.link)
                    ? el(
                        'a',
                        {
                          href: idea.link,
                          class: 'wrap',
                          target: '_blank',
                          rel: 'noopener noreferrer'
                        },
                        [idea.link]
                      )
                    : null,
                  frames(idea.images, workspace.urls, idea.title),
                  idea.tasks?.length
                    ? el(
                        'ul',
                        {},
                        idea.tasks.map((task) =>
                          el('li', {}, [
                            `${task.body} (${statusText(task.status)})`,
                            task.due_date
                              ? ` · ${formatDate(task.due_date)}`
                              : ''
                          ])
                        )
                      )
                    : el('p', { class: 'meta' }, ['Keine Aufgaben'])
                ])
              )
            )
          : el('p', {}, ['Keine aktive Idee.']),
        el('h3', {}, ['Geschenkhistorie']),
        gifts.length
          ? el(
              'ul',
              { class: 'stack' },
              gifts.map((gift) =>
                el('li', { class: 'overview-block' }, [
                  el('p', { class: 'idea-title' }, [gift.title]),
                  el('p', {}, [
                    `${formatDate(gift.gift_date)} · ${gift.occasion?.name || 'Anlass'}`
                  ]),
                  gift.note ? el('p', {}, [gift.note]) : null,
                  frames(gift.images, workspace.urls, gift.title)
                ])
              )
            )
          : el('p', {}, ['Noch kein Geschenk eingetragen.'])
      ])
    )
  }
}
