import {
  adminClient,
  corsHeaders,
  json,
  noContent,
  sha256Hex
} from '../_shared/http.ts'

const UNAVAILABLE = 'Dieser Freigabelink ist nicht verfügbar'
const TOKEN = /^[A-Za-z0-9_-]{43,128}$/
const UUID = /^[0-9a-f-]{36}$/i
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return noContent()
  if (request.method !== 'GET')
    return json({ error: 'Methode nicht erlaubt.' }, 405)

  const url = new URL(request.url)
  const token = url.searchParams.get('token') || ''
  const imageId = url.searchParams.get('image') || ''
  if (!TOKEN.test(token) || !UUID.test(imageId))
    return json({ error: UNAVAILABLE }, 404)

  const admin = adminClient()
  const tokenHash = await sha256Hex(token)
  const { data: share } = await admin
    .from('shares')
    .select('id, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle()
  if (
    !share ||
    share.revoked_at ||
    new Date(share.expires_at).getTime() <= Date.now()
  ) {
    return json({ error: UNAVAILABLE }, 404)
  }

  const { data: image } = await admin
    .from('idea_images')
    .select('id, idea_id, storage_path, content_type')
    .eq('id', imageId)
    .maybeSingle()
  if (!image || !TYPES.has(image.content_type))
    return json({ error: UNAVAILABLE }, 404)

  const { data: idea } = await admin
    .from('ideas')
    .select('id, person_id, archived_at')
    .eq('id', image.idea_id)
    .maybeSingle()
  if (!idea || idea.archived_at) return json({ error: UNAVAILABLE }, 404)

  const { data: item } = await admin
    .from('share_items')
    .select('id')
    .eq('share_id', share.id)
    .eq('idea_id', idea.id)
    .eq('person_id', idea.person_id)
    .maybeSingle()
  if (!item) return json({ error: UNAVAILABLE }, 404)

  const { data: file, error } = await admin.storage
    .from('idea-images')
    .download(image.storage_path)
  if (error || !file) return json({ error: UNAVAILABLE }, 404)

  return new Response(file, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': image.content_type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store'
    }
  })
})
