export function isConfigured() {
  const url = String(import.meta.env.VITE_SUPABASE_URL || '').trim()
  const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim()
  if (!url || !key) return false
  if (url.includes('DEIN-PROJEKT') || key.includes('ERSETZEN')) return false
  return true
}

export function supabaseUrl() {
  return String(import.meta.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '')
}

export function supabaseKey() {
  return String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim()
}

export function publicAppUrl() {
  const url = new URL(import.meta.env.BASE_URL, window.location.href)
  url.search = ''
  url.hash = ''
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url.href
}
