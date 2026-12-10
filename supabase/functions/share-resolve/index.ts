import { adminClient, json, noContent, sha256Hex } from '../_shared/http.ts'

const UNAVAILABLE = 'Dieser Freigabelink ist nicht verfügbar'
const TOKEN = /^[A-Za-z0-9_-]{43,128}$/

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return noContent()
  if (request.method !== 'POST')
    return json({ error: 'Methode nicht erlaubt.' }, 405)

  let token = ''
  try {
    const body = await request.json()
    token = String(body?.token || '')
  } catch {
    token = ''
  }
  if (!TOKEN.test(token)) return json({ error: UNAVAILABLE }, 404)

  const admin = adminClient()
  const tokenHash = await sha256Hex(token)
  const { data: share, error } = await admin
    .from('shares')
    .select('id, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle()
  if (
    error ||
    !share ||
    share.revoked_at ||
    new Date(share.expires_at).getTime() <= Date.now()
  ) {
    return json({ error: UNAVAILABLE }, 404)
  }

  const { data: items, error: itemError } = await admin
    .from('share_items')
    .select('idea_id, person_id')
    .eq('share_id', share.id)
  if (itemError)
    return json({ error: 'Die Freigabe konnte nicht geladen werden.' }, 500)
  const ideaIds = (items || []).map((item) => item.idea_id)
  if (!ideaIds.length) return json({ expires_at: share.expires_at, people: [] })

  const { data: ideas, error: ideaError } = await admin
    .from('ideas')
    .select('id, title, note, link, person_id, archived_at, occasion_id')
    .in('id', ideaIds)
    .is('archived_at', null)
  if (ideaError)
    return json({ error: 'Die Freigabe konnte nicht geladen werden.' }, 500)

  const allowed = new Map(
    (items || []).map((item) => [item.idea_id, item.person_id])
  )
  const visible = (ideas || []).filter(
    (idea) => allowed.get(idea.id) === idea.person_id
  )
  const visibleIds = visible.map((idea) => idea.id)
  const personIds = [...new Set(visible.map((idea) => idea.person_id))]
  const occasionIds = [...new Set(visible.map((idea) => idea.occasion_id))]

  const [peopleResult, occasionsResult, imagesResult] = await Promise.all([
    personIds.length
      ? admin.from('people').select('id, name').in('id', personIds)
      : Promise.resolve({ data: [], error: null }),
    occasionIds.length
      ? admin.from('occasions').select('id, name').in('id', occasionIds)
      : Promise.resolve({ data: [], error: null }),
    visibleIds.length
      ? admin
          .from('idea_images')
          .select('id, idea_id, content_type, sort_order')
          .in('idea_id', visibleIds)
      : Promise.resolve({ data: [], error: null })
  ])
  if (peopleResult.error || occasionsResult.error || imagesResult.error) {
    return json({ error: 'Die Freigabe konnte nicht geladen werden.' }, 500)
  }

  const peopleById = new Map(
    (peopleResult.data || []).map((person) => [person.id, person.name])
  )
  const occasionsById = new Map(
    (occasionsResult.data || []).map((occasion) => [occasion.id, occasion.name])
  )
  const grouped = new Map<string, { name: string; ideas: unknown[] }>()
  for (const idea of visible) {
    const name = peopleById.get(idea.person_id) || 'Person'
    const bucket = grouped.get(idea.person_id) || { name, ideas: [] }
    const images = (imagesResult.data || [])
      .filter((image) => image.idea_id === idea.id)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((image) => ({ id: image.id, content_type: image.content_type }))
    bucket.ideas.push({
      id: idea.id,
      title: idea.title,
      note: idea.note,
      link: idea.link,
      occasion: occasionsById.get(idea.occasion_id) || '',
      images
    })
    grouped.set(idea.person_id, bucket)
  }

  const people = [...grouped.values()].sort((a, b) =>
    a.name.localeCompare(b.name, 'de')
  )
  return json({ expires_at: share.expires_at, people })
})
