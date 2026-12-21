import { fetchSharedImage, explain, resolveShare } from '../data/api.js'
import { isSafeHttpUrl } from '../lib/format.js'
import { el, replace } from '../ui/dom.js'
import { errorBanner, loadingLine } from '../ui/feedback.js'

export function renderPublicShare(token) {
  const main = el('main', { class: 'public-share' }, [
    loadingLine('Freigabe wird geprüft …')
  ])
  load(main, token)
  return el('div', { class: 'public-shell' }, [main])
}

async function load(main, token) {
  try {
    const payload = await resolveShare(token)
    const people = payload.people || []
    replace(main, [
      el('p', { class: 'eyebrow' }, ['Geschenk-Manager']),
      el('h1', {}, ['Mit dir geteilte Ideen']),
      el('p', { class: 'lede' }, [
        'Dies ist eine eingeschränkte Freigabe. Andere Daten des Kontos sind hier nicht sichtbar.'
      ]),
      people.length
        ? people.map((person) =>
            el('section', { class: 'card stack' }, [
              el('h2', {}, [person.name]),
              ...(person.ideas || []).map((idea) => renderIdea(token, idea))
            ])
          )
        : el('p', {}, ['Für diesen Link sind gerade keine Ideen sichtbar.'])
    ])
  } catch (error) {
    if (error.code === 'share-unavailable') {
      replace(main, [
        el('h1', {}, ['Dieser Freigabelink ist nicht verfügbar']),
        el('p', { class: 'lede' }, [
          'Der Link ist ungültig, abgelaufen oder wurde widerrufen. Freigaben gelten sieben Tage.'
        ])
      ])
      return
    }
    replace(main, [
      errorBanner(explain(error), () => {
        replace(main, [loadingLine('Freigabe wird geprüft …')])
        load(main, token)
      })
    ])
  }
}

function renderIdea(token, idea) {
  const images = el('div', { class: 'thumb-row' })
  for (const image of idea.images || []) {
    const frame = el('div', { class: 'thumb-frame' })
    frame.append(el('span', { class: 'thumb-fallback' }, ['Bild wird geladen']))
    images.append(frame)
    fetchSharedImage(token, image.id).then((url) => {
      frame.replaceChildren(
        url
          ? el('img', { src: url, alt: idea.title })
          : el('span', { class: 'thumb-fallback' }, ['Bild nicht verfügbar'])
      )
    })
  }
  return el('article', { class: 'stack' }, [
    el('h3', {}, [idea.title]),
    idea.occasion ? el('p', { class: 'chip' }, [idea.occasion]) : null,
    idea.note ? el('p', {}, [idea.note]) : null,
    idea.link && isSafeHttpUrl(idea.link)
      ? el(
          'a',
          {
            class: 'wrap',
            href: idea.link,
            target: '_blank',
            rel: 'noopener noreferrer'
          },
          [idea.link]
        )
      : null,
    images
  ])
}
