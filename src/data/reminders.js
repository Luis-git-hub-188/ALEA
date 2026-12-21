import { supabase } from '../lib/supabase.js'
import { supabaseKey, supabaseUrl } from '../lib/config.js'

// Schickt die Erinnerungsmails des angemeldeten Kontos sofort als Testmail.
export async function sendTestReminder() {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Bitte melde dich erneut an.')
  const response = await fetch(`${supabaseUrl()}/functions/v1/send-reminders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseKey(),
      Authorization: `Bearer ${data.session.access_token}`
    },
    body: JSON.stringify({ selfTest: true })
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new Error(
      payload.error || 'Die Testmail konnte nicht verschickt werden.'
    )
  return payload
}
