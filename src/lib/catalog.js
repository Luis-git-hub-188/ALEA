import { CATALOG } from '../data/catalog-data.js'
import { normalizeText, tokenize } from './format.js'

const THEME_WORDS = {
  lesen: [
    'lesen',
    'buch',
    'roman',
    'krimi',
    'bibliothek',
    'literatur',
    'gedicht',
    'hörbuch'
  ],
  kochen: ['kochen', 'backen', 'küche', 'rezept', 'essen', 'frühstück'],
  garten: [
    'garten',
    'pflanzen',
    'blumen',
    'balkon',
    'kräuter',
    'natur',
    'bienen'
  ],
  sport: [
    'sport',
    'laufen',
    'wandern',
    'yoga',
    'fitness',
    'fahrrad',
    'training',
    'rad'
  ],
  kreativ: [
    'kreativ',
    'malen',
    'zeichnen',
    'basteln',
    'foto',
    'handarbeit',
    'stricken'
  ],
  erlebnis: ['erlebnis', 'ausflug', 'reise', 'konzert', 'kino', 'picknick'],
  musik: ['musik', 'konzert', 'gitarre', 'klavier', 'kopfhörer'],
  genuss: ['genuss', 'kaffee', 'tee', 'schokolade', 'süß'],
  wohlfühlen: ['ruhe', 'entspannung', 'gemütlich', 'wohlfühlen', 'decke']
}

const byId = new Map(CATALOG.map((entry) => [entry.id, entry]))
const byTitle = new Map(
  CATALOG.map((entry) => [normalizeText(entry.title), entry])
)

function tokenHits(token, keyword) {
  const left = normalizeText(token)
  const right = normalizeText(keyword)
  if (!left || !right) return false
  if (left === right) return true
  if (
    left.length >= 4 &&
    right.length >= 4 &&
    (left.startsWith(right) || right.startsWith(left))
  )
    return true
  return false
}

function themesFromText(value) {
  const tokens = tokenize(value)
  return Object.entries(THEME_WORDS)
    .filter(([, words]) =>
      words.some((word) => tokens.some((token) => tokenHits(token, word)))
    )
    .map(([theme]) => theme)
}

function themesForRecord(record) {
  if (record.catalog_id && byId.has(record.catalog_id))
    return byId.get(record.catalog_id).themes
  const known = byTitle.get(normalizeText(record.title))
  if (known) return known.themes
  return themesFromText(`${record.title || ''} ${record.note || ''}`)
}

function stableHash(value) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function occasionScore(entry, occasion, hasSignals) {
  if (!occasion) return 0
  if (occasion.kind === 'custom') {
    const tokens = tokenize(occasion.name)
    const hit = entry.keywords.some((keyword) =>
      tokens.some((token) => tokenHits(token, keyword))
    )
    return hit ? 3 : 0
  }
  const matches =
    entry.occasions.includes(occasion.kind) || entry.occasions.includes('any')
  if (!hasSignals) return 0
  return matches ? 2 : -2
}

export function suggestIdeas({
  person,
  ideas = [],
  gifts = [],
  occasion = null,
  limit = 3
}) {
  const ownIdeas = ideas.filter((item) => item.person_id === person.id)
  const ownGifts = gifts.filter((item) => item.person_id === person.id)
  const usedTitles = new Set(
    [...ownIdeas, ...ownGifts].map((item) => normalizeText(item.title))
  )
  const usedIds = new Set(
    [...ownIdeas, ...ownGifts].map((item) => item.catalog_id).filter(Boolean)
  )
  const interestTokens = tokenize(
    `${person.interests || ''} ${person.notes || ''}`
  )
  const themeWeights = {}
  for (const record of [...ownIdeas, ...ownGifts]) {
    for (const theme of themesForRecord(record)) {
      themeWeights[theme] = (themeWeights[theme] || 0) + 1
    }
  }
  const hasSignals =
    interestTokens.length > 0 || Object.keys(themeWeights).length > 0

  // Themen merken, die in den letzten 2 Jahren schon verschenkt wurden
  const TWO_YEARS_MS = 2 * 365 * 24 * 60 * 60 * 1000
  const cutoffTime = Date.now() - TWO_YEARS_MS
  const recentThemes = new Set()
  for (const gift of ownGifts) {
    const giftTime = Date.parse(gift.gift_date || '')
    if (!Number.isNaN(giftTime) && giftTime >= cutoffTime) {
      for (const theme of themesForRecord(gift)) {
        recentThemes.add(theme)
      }
    }
  }

  let ranked = CATALOG.filter((entry) => {
    if (usedIds.has(entry.id)) return false
    if (usedTitles.has(normalizeText(entry.title))) return false
    return true
  }).map((entry) => {
    let score = occasionScore(entry, occasion, hasSignals)
    for (const keyword of entry.keywords) {
      if (interestTokens.some((token) => tokenHits(token, keyword))) score += 5
    }
    for (const theme of entry.themes) {
      if (interestTokens.some((token) => tokenHits(token, theme))) score += 4
      if (themeWeights[theme]) score += themeWeights[theme] * 2
    }

    // Begründung zusammenbauen
    const reasons = []
    const interestHits = entry.themes.filter((theme) =>
      interestTokens.some((token) => tokenHits(token, theme))
    )
    const historyHits = entry.themes.filter((theme) => themeWeights[theme])

    if (interestHits.length) reasons.push(`Interessen: ${interestHits.join(', ')}`)
    if (historyHits.length) reasons.push(`Historie: ${historyHits.join(', ')}`)

    // Sanfte Abwertung bei kürzlich ähnlich verschenktem Thema
    if (entry.themes.some((theme) => recentThemes.has(theme))) {
      score -= 0.5
      reasons.push('Kürzlich schon ähnlich verschenkt')
    }

    score += (stableHash(`${person.id}:${entry.id}`) % 997) / 1e6
    return {
      entry,
      score,
      reason: reasons.join(' · ') || 'Passender Katalogvorschlag'
    }
  })

  if (
    !hasSignals &&
    (occasion?.kind === 'birthday' || occasion?.kind === 'christmas')
  ) {
    const matching = ranked.filter(
      (item) =>
        item.entry.occasions.includes(occasion.kind) ||
        item.entry.occasions.includes('any')
    )
    if (matching.length) ranked = matching
  }

  ranked.sort(
    (a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id)
  )

  // Vielfalt nur erzwingen, wenn die Top-Auswahl nicht bereits ein klares Interessen-Match hat
  const perTheme = new Map()
  const suggestions = []
  const hasStrongThemeMatch = ranked
    .slice(0, limit)
    .every((item) => item.reason.startsWith('Interessen:'))

  for (const item of ranked) {
    const mainTheme = item.entry.themes?.[0] || 'allgemein'
    if (!hasStrongThemeMatch && (perTheme.get(mainTheme) || 0) >= 2) continue
    perTheme.set(mainTheme, (perTheme.get(mainTheme) || 0) + 1)
    suggestions.push({
      ...item.entry,
      reason: item.reason
    })
    if (suggestions.length === limit) break
  }

  return suggestions
}