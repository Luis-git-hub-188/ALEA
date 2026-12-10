import { publicAppUrl } from '../lib/config.js'
import { explain } from '../data/api.js'
import { supabase } from '../lib/supabase.js'
import { button, el } from '../ui/dom.js'
import { fieldError, infoBanner, setFieldError } from '../ui/feedback.js'

function emailField(id) {
  const input = el('input', {
    id,
    type: 'email',
    autocomplete: 'username',
    required: true
  })
  return {
    input,
    node: el('div', { class: 'field' }, [
      el('label', { for: id }, ['E-Mail (Pflichtfeld)']),
      input,
      fieldError(id)
    ])
  }
}

function passwordField(id, autocomplete) {
  const input = el('input', {
    id,
    type: 'password',
    autocomplete,
    minlength: '8',
    required: true
  })
  return {
    input,
    node: el('div', { class: 'field' }, [
      el('label', { for: id }, ['Passwort (Pflichtfeld)']),
      input,
      fieldError(id),
      el('p', { class: 'field-hint' }, ['Mindestens 8 Zeichen.'])
    ])
  }
}

export function renderAuth({ configured, flash, authError }) {
  const mode = { value: 'login' }
  const error = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: !authError
  })
  if (authError) error.textContent = authError
  const success = el('div', { class: 'banner', role: 'status', hidden: !flash })
  if (flash) success.append(el('p', {}, [flash]))
  const email = emailField('auth-email')
  const password = passwordField('auth-password', 'current-password')
  const submit = el('button', { class: 'btn', type: 'submit' }, ['Anmelden'])
  const switcher = button('Noch kein Konto? Registrieren', {
    class: 'btn btn-secondary'
  })
  const form = el('form', { class: 'card auth-card stack', novalidate: true }, [
    el('h1', {}, ['Geschenk-Manager']),
    el('p', { class: 'lede' }, [
      'Plane Geschenke von der ersten Idee bis zum Eintrag in der Historie.'
    ]),
    configured
      ? null
      : infoBanner(
          'Die Supabase-Zugangsdaten fehlen. Kopiere .env.example nach .env.local, trage Projekt-URL und Publishable Key ein und starte den Entwicklungsserver neu.'
        ),
    success,
    error,
    email.node,
    password.node,
    submit,
    switcher
  ])

  function showLogin() {
    mode.value = 'login'
    submit.textContent = 'Anmelden'
    switcher.textContent = 'Noch kein Konto? Registrieren'
    password.input.autocomplete = 'current-password'
  }

  function showRegister() {
    mode.value = 'register'
    submit.textContent = 'Registrieren'
    switcher.textContent = 'Schon registriert? Anmelden'
    password.input.autocomplete = 'new-password'
  }

  switcher.addEventListener('click', () => {
    if (mode.value === 'login') showRegister()
    else showLogin()
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    error.hidden = true
    success.hidden = true
    const address = email.input.value.trim()
    const secret = password.input.value
    setFieldError(
      email.input,
      address.includes('@') ? '' : 'Bitte eine gültige E-Mail-Adresse eingeben.'
    )
    setFieldError(
      password.input,
      secret.length >= 8
        ? ''
        : 'Das Passwort muss mindestens 8 Zeichen lang sein.'
    )
    if (!address.includes('@') || secret.length < 8) {
      form.querySelector('[aria-invalid="true"]')?.focus()
      return
    }
    if (!configured || !supabase) {
      error.hidden = false
      error.textContent =
        'Trage zuerst die Supabase-Zugangsdaten in .env.local ein und starte den Server neu.'
      return
    }
    submit.disabled = true
    const label = submit.textContent
    submit.textContent = 'Bitte warten …'
    try {
      if (mode.value === 'register') {
        const { data, error: signError } = await supabase.auth.signUp({
          email: address,
          password: secret,
          options: { emailRedirectTo: publicAppUrl() }
        })
        if (signError) throw signError
        if (!data.session) {
          success.hidden = false
          success.replaceChildren(
            el('p', {}, [
              'Wenn die Adresse neu ist, schicken wir eine E-Mail zur Bestätigung. Öffne den Link und melde dich danach an.'
            ])
          )
          showLogin()
        }
      } else {
        const { error: signError } = await supabase.auth.signInWithPassword({
          email: address,
          password: secret
        })
        if (signError) throw signError
      }
    } catch (caught) {
      error.hidden = false
      error.textContent = explain(caught)
    } finally {
      submit.disabled = false
      submit.textContent =
        mode.value === 'register'
          ? 'Registrieren'
          : label === 'Registrieren'
            ? 'Anmelden'
            : label
      if (mode.value === 'login') submit.textContent = 'Anmelden'
    }
  })

  return el('div', { class: 'auth-screen' }, [form])
}
