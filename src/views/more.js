import { el, routeLink } from '../ui/dom.js'

export function renderMore(outlet) {
  outlet.append(
    el('h1', {}, ['Mehr']),
    el('nav', { 'aria-label': 'Weitere Bereiche' }, [
      el('ul', { class: 'card-list' }, [
        el('li', { class: 'card' }, [
          routeLink('/anlaesse', 'Anlässe', { class: 'person-name' })
        ]),
        el('li', { class: 'card' }, [
          routeLink('/geschenkuebersicht', 'Geschenkübersicht', {
            class: 'person-name'
          })
        ]),
        el('li', { class: 'card' }, [
          routeLink('/einstellungen', 'Einstellungen', { class: 'person-name' })
        ])
      ])
    ])
  )
}
