import './styles/tokens.css'
import './styles/app.css'
import { isConfigured } from './lib/config.js'
import { navigate, parseRoute, TITLES } from './lib/router.js'
import {
  consumeAuthRedirect,
  supabase,
  takeAuthError,
  takeFlash
} from './lib/supabase.js'
import { explain, listShares, loadWorkspace } from './data/api.js'
import { button, el } from './ui/dom.js'
import { errorBanner, loadingLine } from './ui/feedback.js'
import { renderShell } from './ui/shell.js'
import { renderAuth } from './views/auth.js'
import { renderHome } from './views/home.js'
import { renderPeople } from './views/people.js'
import { renderPerson } from './views/person.js'
import { renderIdeas } from './views/ideas.js'
import { renderOccasions } from './views/occasions.js'
import { renderOverview } from './views/overview.js'
import { renderSettings } from './views/settings.js'
import { renderMore } from './views/more.js'
import { renderPublicShare } from './views/share-public.js'

let generation = 0
let scheduled = false

function scheduleRender() {
  if (scheduled) return
  scheduled = true
  queueMicrotask(() => {
    scheduled = false
    void render()
  })
}

async function render() {
  const current = ++generation
  const alive = () => current === generation
  const route = parseRoute()
  document.title = `${TITLES[route.name] || 'Geschenk-Manager'} · Geschenk-Manager`
  const root = document.querySelector('#app')
  if (!isConfigured()) {
    document.title = 'Anmeldung · Geschenk-Manager'
    root.replaceChildren(
      renderAuth({
        configured: false,
        flash: takeFlash(),
        authError: takeAuthError()
      })
    )
    return
  }
  if (route.name === 'share') {
    root.replaceChildren(renderPublicShare(route.params[0]))
    return
  }
  const { data } = await supabase.auth.getSession()
  if (!alive()) return
  const session = data.session
  if (!session) {
    if (route.name !== 'auth') {
      navigate('/anmelden')
      return
    }
    root.replaceChildren(
      renderAuth({
        configured: true,
        flash: takeFlash(),
        authError: takeAuthError()
      })
    )
    return
  }
  if (route.name === 'auth' || route.name === 'notfound') {
    navigate('/')
    return
  }
  const page = document.createElement('div')
  page.className = 'page'
  root.replaceChildren(
    renderShell({
      title: TITLES[route.name],
      active: route.name,
      content: page
    })
  )
  page.append(loadingLine())
  try {
    if (route.name === 'settings') {
      const [workspace, shares] = await Promise.all([
        loadWorkspace(),
        listShares()
      ])
      if (!alive()) return
      page.replaceChildren()
      renderSettings(page, { ...workspace, shares }, () => scheduleRender())
      return
    }
    if (route.name === 'more') {
      await loadWorkspace()
      if (!alive()) return
      page.replaceChildren()
      renderMore(page)
      return
    }
    const workspace = await loadWorkspace()
    if (!alive()) return
    page.replaceChildren()
    if (route.name === 'home') renderHome(page, workspace)
    else if (route.name === 'people')
      renderPeople(page, workspace, { openNew: route.query.get('neu') === '1' })
    else if (route.name === 'person')
      renderPerson(page, workspace, route.params[0])
    else if (route.name === 'ideas')
      renderIdeas(page, workspace, {
        focusForm: route.query.get('neu') === '1'
      })
    else if (route.name === 'occasions') renderOccasions(page, workspace)
    else if (route.name === 'overview') renderOverview(page, workspace)
  } catch (error) {
    if (!alive()) return
    if (error?.code === 'missing-profile') {
      root.replaceChildren(missingProfileScreen())
      return
    }
    page.replaceChildren(
      errorBanner(
        `${explain(error)} Die eingegebenen Daten bleiben in offenen Formularen erhalten, sofern die Seite nicht neu geladen wurde.`,
        () => scheduleRender()
      )
    )
  }
}

function missingProfileScreen() {
  const note = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: true
  })
  const logout = button('Abmelden', {
    class: 'btn',
    onClick: async () => {
      note.hidden = true
      logout.disabled = true
      try {
        await supabase.auth.signOut({ scope: 'local' })
      } catch (error) {
        note.hidden = false
        note.textContent = explain(error)
        logout.disabled = false
      }
    }
  })
  return el('div', { class: 'auth-screen' }, [
    el('section', { class: 'auth-card stack' }, [
      el('h1', {}, ['Konto nicht mehr vorhanden']),
      el('p', {}, [
        'Die Anmeldung in diesem Browser gehört zu einem Konto, das gelöscht wurde. Melde dich ab, damit du wieder zur Anmeldemaske kommst.'
      ]),
      note,
      logout
    ])
  ])
}

async function boot() {
  const redirecting = await consumeAuthRedirect()
  if (redirecting) return
  if (supabase) {
    supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT')
        document.querySelector('#app')?.replaceChildren()
      scheduleRender()
    })
  }
  window.addEventListener('hashchange', scheduleRender)
  scheduleRender()
}

void boot()
