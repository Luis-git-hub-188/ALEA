import { el, routeLink } from './dom.js'
import { icons } from './icons.js'

const LINKS = [
  { path: '/', label: 'Start', icon: 'home', id: 'home' },
  { path: '/personen', label: 'Personen', icon: 'people', id: 'people' },
  { path: '/ideen', label: 'Ideen', icon: 'gift', id: 'ideas' },
  { path: '/anlaesse', label: 'Anlässe', icon: 'calendar', id: 'occasions' },
  {
    path: '/geschenkuebersicht',
    label: 'Geschenkübersicht',
    icon: 'gift',
    id: 'overview'
  },
  {
    path: '/einstellungen',
    label: 'Einstellungen',
    icon: 'more',
    id: 'settings'
  }
]

const TABS = [
  { path: '/', label: 'Start', icon: 'home', id: 'home' },
  { path: '/personen', label: 'Personen', icon: 'people', id: 'people' },
  { path: '/ideen', label: 'Ideen', icon: 'gift', id: 'ideas' },
  { path: '/mehr', label: 'Mehr', icon: 'more', id: 'more' }
]

function isCurrent(link, active, mobile = false) {
  if (link.id === 'people') return active === 'people' || active === 'person'
  if (mobile && link.id === 'more')
    return ['more', 'occasions', 'overview', 'settings'].includes(active)
  return link.id === active
}

function item(link, active, mobile = false) {
  const current = isCurrent(link, active, mobile)
  return routeLink(
    link.path,
    [icons[link.icon](), el('span', {}, [link.label])],
    {
      class: current ? 'nav-link is-active' : 'nav-link',
      'aria-current': current ? 'page' : null
    }
  )
}

export function renderShell({ title, active, content }) {
  return el('div', { class: 'app-shell' }, [
    el('aside', { class: 'sidebar' }, [
      el('p', { class: 'brand' }, ['Geschenk-Manager']),
      el('p', { class: 'brand-note' }, ['Persönliche Planung']),
      el('nav', { 'aria-label': 'Bereiche' }, [
        el(
          'ul',
          { class: 'nav-list' },
          LINKS.map((link) => el('li', {}, [item(link, active)]))
        )
      ])
    ]),
    el('div', { class: 'workspace' }, [
      el('a', { class: 'skip-link', href: '#inhalt' }, ['Zum Inhalt']),
      el('header', { class: 'topbar' }, [
        el('p', { class: 'topbar-title' }, [title])
      ]),
      el('main', { id: 'inhalt', class: 'content', tabindex: '-1' }, [content]),
      el(
        'nav',
        { class: 'tabbar', 'aria-label': 'Hauptnavigation' },
        TABS.map((link) => item(link, active, true))
      )
    ])
  ])
}
