import { IMAGE_MIME, LIMITS } from '../lib/limits.js'
import { supabase } from '../lib/supabase.js'
import { supabaseKey, supabaseUrl } from '../lib/config.js'
import { userError } from '../lib/errors.js'

async function requireUser() {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Bitte melde dich erneut an.')
  return data.session.user
}

async function fetchAll(table, refine) {
  const pageSize = 1000
  const rows = []
  for (let from = 0; ; from += pageSize) {
    let query = supabase
      .from(table)
      .select('*')
      .range(from, from + pageSize - 1)
    if (refine) query = refine(query)
    const { data, error } = await query
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < pageSize) break
  }
  return rows
}

function groupBy(rows, key) {
  const map = new Map()
  for (const row of rows) {
    const bucket = map.get(row[key]) || []
    bucket.push(row)
    map.set(row[key], bucket)
  }
  return map
}

export function assembleWorkspace({
  people,
  occasions,
  ideas,
  images,
  tasks,
  gifts,
  recipients,
  occasionPeople = []
}) {
  const peopleById = new Map(people.map((person) => [person.id, person]))
  const occasionsById = new Map(
    occasions.map((occasion) => [occasion.id, occasion])
  )
  const imagesByIdea = groupBy(images, 'idea_id')
  const tasksByIdea = groupBy(tasks, 'idea_id')
  const fullIdeas = ideas.map((idea) => ({
    ...idea,
    person: peopleById.get(idea.person_id) || null,
    occasion: occasionsById.get(idea.occasion_id) || null,
    tasks: (tasksByIdea.get(idea.id) || []).sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1
      return String(a.due_date || '9999').localeCompare(
        String(b.due_date || '9999')
      )
    }),
    images: (imagesByIdea.get(idea.id) || []).sort(
      (a, b) => a.sort_order - b.sort_order
    )
  }))
  const fullGifts = gifts.map((gift) => ({
    ...gift,
    person: peopleById.get(gift.person_id) || null,
    occasion: occasionsById.get(gift.occasion_id) || null,
    images: imagesByIdea.get(gift.source_idea_id) || []
  }))
  return {
    people,
    occasions,
    ideas: fullIdeas,
    gifts: fullGifts,
    recipients,
    occasionPeople
  }
}

export async function signPaths(paths) {
  const unique = [...new Set(paths.filter(Boolean))]
  const map = new Map()
  if (!unique.length) return map
  const { data, error } = await supabase.storage
    .from('idea-images')
    .createSignedUrls(unique, 60 * 60)
  if (error) throw error
  for (const row of data || []) {
    if (row.path && row.signedUrl && !row.error)
      map.set(row.path, row.signedUrl)
  }
  return map
}

export async function loadWorkspace() {
  const user = await requireUser()
  const [
    people,
    occasions,
    ideas,
    images,
    tasks,
    gifts,
    recipients,
    occasionPeople,
    profileResult
  ] = await Promise.all([
    fetchAll('people', (query) => query.order('name', { ascending: true })),
    fetchAll('occasions', (query) => query.order('name', { ascending: true })),
    fetchAll('ideas', (query) =>
      query.order('created_at', { ascending: false })
    ),
    fetchAll('idea_images', (query) =>
      query.order('sort_order', { ascending: true })
    ),
    fetchAll('tasks', (query) =>
      query.order('created_at', { ascending: true })
    ),
    fetchAll('gifts', (query) =>
      query.order('gift_date', { ascending: false })
    ),
    fetchAll('christmas_recipients'),
    fetchAll('occasion_people'),
    supabase
      .from('profiles')
      .select('id, reminder_enabled')
      .eq('id', user.id)
      .maybeSingle()
  ])
  if (profileResult.error) throw profileResult.error
  if (!profileResult.data) {
    const missing = new Error(
      'Die Anmeldung in diesem Browser gehört zu einem Konto, das gelöscht wurde.'
    )
    missing.code = 'missing-profile'
    throw missing
  }
  const workspace = assembleWorkspace({
    people,
    occasions,
    ideas,
    images,
    tasks,
    gifts,
    recipients,
    occasionPeople
  })
  const urls = await signPaths(images.map((image) => image.storage_path))
  return { user, profile: profileResult.data, ...workspace, urls }
}

export async function createPerson(values) {
  const user = await requireUser()
  const { data, error } = await supabase
    .from('people')
    .insert({
      account_id: user.id,
      name: values.name,
      birth_date: values.birth_date || null,
      interests: values.interests || null,
      notes: values.notes || null
    })
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function updatePerson(id, values) {
  const { data, error } = await supabase
    .from('people')
    .update({
      name: values.name,
      birth_date: values.birth_date || null,
      interests: values.interests || null,
      notes: values.notes || null
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function deletePerson(personId, ideas) {
  const paths = ideas
    .filter((idea) => idea.person_id === personId)
    .flatMap((idea) => idea.images.map((image) => image.storage_path))
  if (paths.length) {
    const { error } = await supabase.storage.from('idea-images').remove(paths)
    if (error) throw error
  }
  const { error } = await supabase.from('people').delete().eq('id', personId)
  if (error) throw error
}

export async function createOccasion(values) {
  const user = await requireUser()
  const { data, error } = await supabase
    .from('occasions')
    .insert({
      account_id: user.id,
      name: values.name,
      kind: 'custom',
      occasion_date: values.occasion_date || null
    })
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function updateOccasion(id, values) {
  const { data, error } = await supabase
    .from('occasions')
    .update({
      name: values.name,
      occasion_date: values.occasion_date || null
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function deleteOccasion(occasion, replacement) {
  if (occasion.kind !== 'custom') {
    throw new Error('Geburtstag und Weihnachten können nicht gelöscht werden.')
  }
  if (replacement) {
    const ideaPatch = { occasion_id: replacement.id }
    if (replacement.kind === 'christmas')
      ideaPatch.target_year = replacement.targetYear
    const { error: ideaError } = await supabase
      .from('ideas')
      .update(ideaPatch)
      .eq('occasion_id', occasion.id)
    if (ideaError) throw ideaError
    const { error: giftError } = await supabase
      .from('gifts')
      .update({ occasion_id: replacement.id })
      .eq('occasion_id', occasion.id)
    if (giftError) throw giftError
  }
  const { error } = await supabase
    .from('occasions')
    .delete()
    .eq('id', occasion.id)
  if (error) throw error
}

export async function saveIdea(values, ideaId) {
  const user = await requireUser()
  const payload = {
    person_id: values.person_id,
    occasion_id: values.occasion_id,
    title: values.title,
    note: values.note || null,
    link: values.link || null,
    planned_date: values.planned_date || null,
    target_year: values.target_year || null,
    catalog_id: values.catalog_id || null
  }
  if (!ideaId) payload.account_id = user.id
  const query = ideaId
    ? supabase.from('ideas').update(payload).eq('id', ideaId)
    : supabase.from('ideas').insert(payload)
  const { data, error } = await query.select('*').single()
  if (error) throw error
  return data
}

export async function updateIdeaFields(id, patch) {
  const { data, error } = await supabase
    .from('ideas')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function deleteIdea(idea) {
  const { data: gift, error: giftError } = await supabase
    .from('gifts')
    .select('id')
    .eq('source_idea_id', idea.id)
    .maybeSingle()
  if (giftError) throw giftError
  if (gift || idea.archived_at) {
    throw new Error(
      'Diese Idee bleibt erhalten, weil ein Geschenk darauf verweist.'
    )
  }
  const paths = (idea.images || []).map((image) => image.storage_path)
  const { error } = await supabase.from('ideas').delete().eq('id', idea.id)
  if (error) throw error
  if (paths.length) {
    const { error: storageError } = await supabase.storage
      .from('idea-images')
      .remove(paths)
    if (storageError)
      throw new Error(
        'Die Idee wurde gelöscht, eine Bilddatei konnte nicht entfernt werden.'
      )
  }
}

export function imageMime(file) {
  return IMAGE_MIME[file.type] || ''
}

export async function uploadIdeaImage(ideaId, file) {
  const contentType = imageMime(file)
  if (!contentType) throw new Error('Nur JPEG, PNG oder WebP sind erlaubt.')
  if (file.size > LIMITS.imageBytes)
    throw new Error('Bilder dürfen höchstens 5 MB groß sein.')
  const { data, error } = await supabase.rpc('prepare_idea_image', {
    p_idea_id: ideaId,
    p_content_type: contentType
  })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row?.storage_path)
    throw new Error('Der Bildpfad konnte nicht angelegt werden.')
  const { error: uploadError } = await supabase.storage
    .from('idea-images')
    .upload(row.storage_path, file, {
      contentType,
      upsert: false
    })
  if (uploadError) {
    await supabase.storage.from('idea-images').remove([row.storage_path])
    await supabase.rpc('discard_idea_image', { p_image_id: row.image_id })
    throw uploadError
  }
  return row
}

export async function removeIdeaImage(image) {
  const { error } = await supabase.rpc('discard_idea_image', {
    p_image_id: image.id
  })
  if (error) throw error
  const { error: storageError } = await supabase.storage
    .from('idea-images')
    .remove([image.storage_path])
  if (storageError) {
    throw new Error(
      'Die Bildzuordnung wurde entfernt, die Datei selbst aber nicht. Bitte den Vorgang erneut anstoßen.'
    )
  }
}

export async function createTask(ideaId, values) {
  const user = await requireUser()
  const { data, error } = await supabase
    .from('tasks')
    .insert({
      account_id: user.id,
      idea_id: ideaId,
      body: values.body,
      due_date: values.due_date || null,
      status: 'open'
    })
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function updateTask(id, patch) {
  const { data, error } = await supabase
    .from('tasks')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function deleteTask(id) {
  const { error } = await supabase.from('tasks').delete().eq('id', id)
  if (error) throw error
}

export async function convertIdeaToGift(values) {
  const { data, error } = await supabase.rpc('convert_idea_to_gift', {
    p_idea_id: values.idea_id,
    p_person_id: values.person_id,
    p_occasion_id: values.occasion_id,
    p_gift_date: values.gift_date,
    p_title: values.title,
    p_note: values.note || null,
    p_link: values.link || null
  })
  if (error) throw error
  return data
}

export async function createGift(values) {
  const user = await requireUser()
  const { data, error } = await supabase
    .from('gifts')
    .insert({
      account_id: user.id,
      person_id: values.person_id,
      occasion_id: values.occasion_id,
      gift_date: values.gift_date,
      title: values.title,
      note: values.note || null,
      link: values.link || null
    })
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function deleteGift(id) {
  const { error } = await supabase.from('gifts').delete().eq('id', id)
  if (error) throw error
}

export async function saveOccasionPeople(occasionId, personIds) {
  const user = await requireUser()
  const { data: existing, error } = await supabase
    .from('occasion_people')
    .select('id, person_id')
    .eq('occasion_id', occasionId)
  if (error) throw error
  const wanted = new Set(personIds)
  const current = new Map(
    (existing || []).map((row) => [row.person_id, row.id])
  )
  const removeIds = [...current.entries()]
    .filter(([personId]) => !wanted.has(personId))
    .map(([, id]) => id)
  const add = [...wanted].filter((personId) => !current.has(personId))
  if (removeIds.length) {
    const { error: deleteError } = await supabase
      .from('occasion_people')
      .delete()
      .in('id', removeIds)
    if (deleteError) throw deleteError
  }
  if (add.length) {
    const { error: insertError } = await supabase
      .from('occasion_people')
      .insert(
        add.map((personId) => ({
          account_id: user.id,
          occasion_id: occasionId,
          person_id: personId
        }))
      )
    if (insertError) throw insertError
  }
}

export async function setChristmasRecipient(personId, year, marked) {
  const user = await requireUser()
  if (marked) {
    const { error } = await supabase.from('christmas_recipients').upsert(
      {
        account_id: user.id,
        person_id: personId,
        year
      },
      { onConflict: 'account_id,person_id,year' }
    )
    if (error) throw error
    return
  }
  const { error } = await supabase
    .from('christmas_recipients')
    .delete()
    .eq('person_id', personId)
    .eq('year', year)
  if (error) throw error
}

export async function setReminder(enabled) {
  const user = await requireUser()
  const { error } = await supabase
    .from('profiles')
    .update({ reminder_enabled: enabled })
    .eq('id', user.id)
  if (error) throw error
}

export async function listShares() {
  const shares = await fetchAll('shares', (query) =>
    query.order('created_at', { ascending: false })
  )
  const items = await fetchAll('share_items')
  const ideas = await fetchAll('ideas')
  const people = await fetchAll('people')
  const ideaById = new Map(ideas.map((idea) => [idea.id, idea]))
  const peopleById = new Map(people.map((person) => [person.id, person]))
  return shares.map((share) => ({
    ...share,
    items: items
      .filter((item) => item.share_id === share.id)
      .map((item) => ({
        ...item,
        idea: ideaById.get(item.idea_id) || null,
        person: peopleById.get(item.person_id) || null
      }))
  }))
}

function bytesToToken(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export async function createShare(ideas) {
  const user = await requireUser()
  const tokenBytes = new Uint8Array(32)
  crypto.getRandomValues(tokenBytes)
  const token = bytesToToken(tokenBytes)
  const tokenHash = await sha256Hex(token)
  const { data: share, error } = await supabase
    .from('shares')
    .insert({
      account_id: user.id,
      token_hash: tokenHash
    })
    .select('id, expires_at, created_at')
    .single()
  if (error) throw error
  const rows = ideas.map((idea) => ({
    account_id: user.id,
    share_id: share.id,
    idea_id: idea.id,
    person_id: idea.person_id
  }))
  const { error: itemError } = await supabase.from('share_items').insert(rows)
  if (itemError) {
    await supabase.from('shares').delete().eq('id', share.id)
    throw itemError
  }
  return { token, share }
}

export async function revokeShare(id) {
  const { error } = await supabase
    .from('shares')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}

export async function deleteShare(id) {
  const { error } = await supabase.from('shares').delete().eq('id', id)
  if (error) throw error
}

export async function deleteAccount(confirmation) {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Bitte melde dich erneut an.')
  const response = await fetch(`${supabaseUrl()}/functions/v1/delete-account`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseKey(),
      Authorization: `Bearer ${data.session.access_token}`
    },
    body: JSON.stringify({ confirmation })
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new Error(payload.error || 'Das Konto konnte nicht gelöscht werden.')
  await supabase.auth.signOut({ scope: 'local' })
}

const SHARE_UNAVAILABLE = 'Dieser Freigabelink ist nicht verfügbar'
const SHARE_LOAD_ERROR = 'Die Freigabe konnte nicht geladen werden.'

function publicFunctionHeaders(extra = {}) {
  const key = supabaseKey()
  const headers = { apikey: key, ...extra }
  // Older anon keys are JWTs. Publishable keys are not and stay in apikey only.
  if (key.split('.').length === 3) headers.Authorization = `Bearer ${key}`
  return headers
}

export async function resolveShare(token) {
  let response
  try {
    response = await fetch(`${supabaseUrl()}/functions/v1/share-resolve`, {
      method: 'POST',
      cache: 'no-store',
      headers: publicFunctionHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ token })
    })
  } catch {
    throw new Error(SHARE_LOAD_ERROR)
  }
  const payload = await response.json().catch(() => ({}))
  const message = String(payload.error || payload.message || '')
  if (response.status === 404 && /nicht verfügbar/i.test(message)) {
    const unavailable = new Error(SHARE_UNAVAILABLE)
    unavailable.code = 'share-unavailable'
    throw unavailable
  }
  if (!response.ok) throw new Error(SHARE_LOAD_ERROR)
  return payload
}

export async function fetchSharedImage(token, imageId) {
  try {
    const url = new URL(`${supabaseUrl()}/functions/v1/share-image`)
    url.searchParams.set('token', token)
    url.searchParams.set('image', imageId)
    const response = await fetch(url, {
      cache: 'no-store',
      headers: publicFunctionHeaders()
    })
    if (!response.ok) return null
    return URL.createObjectURL(await response.blob())
  } catch {
    return null
  }
}

export function explain(error) {
  return userError(error)
}
