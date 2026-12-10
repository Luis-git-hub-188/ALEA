const ROUTES = [
  ['share', /^\/geteilt\/([^/]+)\/?$/],
  ['person', /^\/personen\/([^/]+)\/?$/],
  ['people', /^\/personen\/?$/],
  ['ideas', /^\/ideen\/?$/],
  ['occasions', /^\/anlaesse\/?$/],
  ['overview', /^\/geschenkuebersicht\/?$/],
  ['settings', /^\/einstellungen\/?$/],
  ['more', /^\/mehr\/?$/],
  ['auth', /^\/anmelden\/?$/],
  ['home', /^\/?$/]
]

export function parseRoute() {
  const raw = window.location.hash || '#/'
  const body = raw.startsWith('#') ? raw.slice(1) : raw
  const queryIndex = body.indexOf('?')
  const pathPart = queryIndex === -1 ? body : body.slice(0, queryIndex)
  const query = new URLSearchParams(
    queryIndex === -1 ? '' : body.slice(queryIndex + 1)
  )
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`
  for (const [name, pattern] of ROUTES) {
    const match = path.match(pattern)
    if (match) return { name, params: match.slice(1), query, path }
  }
  return { name: 'notfound', params: [], query, path }
}

export function navigate(path) {
  const next = `#${path.startsWith('/') ? path : `/${path}`}`
  if (window.location.hash === next) {
    window.dispatchEvent(new Event('hashchange'))
    return
  }
  window.location.hash = next
}

export const TITLES = {
  home: 'Start',
  people: 'Personen',
  person: 'Person',
  ideas: 'Ideen',
  occasions: 'Anlässe',
  overview: 'Geschenkübersicht',
  settings: 'Einstellungen',
  more: 'Mehr',
  auth: 'Anmeldung',
  share: 'Geteilte Ideen',
  notfound: 'Seite'
}
