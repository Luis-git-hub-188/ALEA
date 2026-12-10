import { createClient } from '@supabase/supabase-js'
import {
  isConfigured,
  publicAppUrl,
  supabaseKey,
  supabaseUrl
} from './config.js'

export const supabase = isConfigured()
  ? createClient(supabaseUrl(), supabaseKey(), {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true
      }
    })
  : null

export async function consumeAuthRedirect() {
  if (!supabase) return false
  const url = new URL(window.location.href)
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''))
  const described =
    url.searchParams.get('error_description') ||
    hashParams.get('error_description')
  const looksLikeAuth =
    url.searchParams.has('code') ||
    url.searchParams.has('error') ||
    hashParams.has('access_token') ||
    hashParams.has('error') ||
    hashParams.has('error_description')
  if (!looksLikeAuth) return false

  const { data } = await supabase.auth.getSession()
  let message = described
  if (
    !data.session &&
    (url.searchParams.has('code') || hashParams.has('access_token')) &&
    !described
  ) {
    message =
      'Der Link ist ungültig oder abgelaufen. Bitte melde dich an oder registriere dich erneut.'
  }
  if (message) sessionStorage.setItem('gm-auth-error', message)
  const target = new URL(publicAppUrl())
  target.hash = data.session ? '/' : '/anmelden'
  window.location.replace(target.href)
  return true
}

export function takeAuthError() {
  const message = sessionStorage.getItem('gm-auth-error')
  if (message) sessionStorage.removeItem('gm-auth-error')
  return message
}

export function takeFlash() {
  const message = sessionStorage.getItem('gm-flash')
  if (message) sessionStorage.removeItem('gm-flash')
  return message
}

export function setFlash(message) {
  sessionStorage.setItem('gm-flash', message)
}
