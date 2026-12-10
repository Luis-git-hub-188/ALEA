import { createClient } from 'npm:@supabase/supabase-js@2'
import { adminClient, json, noContent } from '../_shared/http.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return noContent()
  if (request.method !== 'POST')
    return json({ error: 'Methode nicht erlaubt.' }, 405)

  const authHeader = request.headers.get('Authorization') || ''
  if (!authHeader.startsWith('Bearer '))
    return json({ error: 'Nicht angemeldet.' }, 401)

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false }
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  const user = userData.user
  if (userError || !user) return json({ error: 'Nicht angemeldet.' }, 401)

  let confirmation = ''
  try {
    const body = await request.json()
    confirmation = String(body?.confirmation || '')
      .trim()
      .toLowerCase()
  } catch {
    confirmation = ''
  }
  if (!user.email || confirmation !== user.email.toLowerCase()) {
    return json(
      { error: 'Die Bestätigung stimmt nicht mit der E-Mail-Adresse überein.' },
      400
    )
  }

  const admin = adminClient()
  try {
    await removeStorage(admin, user.id)
    const { error } = await admin.auth.admin.deleteUser(user.id)
    if (error && !/not found/i.test(error.message)) throw error
  } catch (error) {
    console.error(
      'delete-account',
      error instanceof Error ? error.message : 'failed'
    )
    return json(
      {
        error:
          'Das Konto konnte nicht vollständig gelöscht werden. Bitte versuche es erneut.'
      },
      500
    )
  }
  return json({ ok: true })
})

async function removeStorage(
  admin: ReturnType<typeof adminClient>,
  userId: string
) {
  const bucket = admin.storage.from('idea-images')
  const paths = await listFiles(bucket, userId)
  for (let index = 0; index < paths.length; index += 100) {
    const chunk = paths.slice(index, index + 100)
    const { error } = await bucket.remove(chunk)
    if (error) throw error
  }
}

async function listFiles(
  bucket: ReturnType<ReturnType<typeof adminClient>['storage']['from']>,
  prefix: string
): Promise<string[]> {
  const paths: string[] = []
  let offset = 0
  while (true) {
    const { data, error } = await bucket.list(prefix, { limit: 100, offset })
    if (error) throw error
    const batch = data || []
    for (const item of batch) {
      const path = prefix ? `${prefix}/${item.name}` : item.name
      if (item.id) paths.push(path)
      else paths.push(...(await listFiles(bucket, path)))
    }
    if (batch.length < 100) break
    offset += batch.length
  }
  return paths
}
