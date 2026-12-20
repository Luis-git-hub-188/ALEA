function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function sanitizeUrl(url) {
  if (!url) return ''
  const trimmed = String(url).trim()
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return ''
}

function formatDate(value) {
  if (!value) return '–'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleDateString('de-DE')
}

function renderGiftRows(gifts = []) {
  if (!gifts.length) {
    return '<tr><td colspan="5" class="empty">Keine Geschenke vorhanden.</td></tr>'
  }

  return gifts
    .map((gift) => {
      const title = escapeHtml(gift.title || 'Unbenannt')
      const person = escapeHtml(gift.person?.name || '–')
      const occasion = escapeHtml(gift.occasion?.name || '–')
      const giftDate = escapeHtml(formatDate(gift.gift_date))
      const note = escapeHtml(gift.note || '')
      const safeUrl = sanitizeUrl(gift.link)
      const linkHtml = safeUrl
        ? `<a href="${escapeHtml(safeUrl)}" rel="noopener noreferrer" target="_blank">Link öffnen</a>`
        : '–'

      return `
        <tr>
          <td><strong>${title}</strong>${note ? `<div class="note">${note}</div>` : ''}</td>
          <td>${person}</td>
          <td>${occasion}</td>
          <td>${giftDate}</td>
          <td>${linkHtml}</td>
        </tr>
      `
    })
    .join('')
}

function renderIdeasSection(ideas = []) {
  if (!ideas.length) return ''

  const rows = ideas
    .map((idea) => {
      const title = escapeHtml(idea.title || 'Unbenannt')
      const person = escapeHtml(idea.person?.name || '–')
      const occasion = escapeHtml(idea.occasion?.name || '–')
      const planned = escapeHtml(
        idea.planned_date
          ? formatDate(idea.planned_date)
          : idea.target_year
            ? String(idea.target_year)
            : '–'
      )
      const note = escapeHtml(idea.note || '')

      return `
        <tr>
          <td><strong>${title}</strong>${note ? `<div class="note">${note}</div>` : ''}</td>
          <td>${person}</td>
          <td>${occasion}</td>
          <td>${planned}</td>
        </tr>
      `
    })
    .join('')

  return `
    <section>
      <h2>Geschenk-Ideen (${ideas.length})</h2>
      <table>
        <thead>
          <tr>
            <th>Idee</th>
            <th>Person</th>
            <th>Anlass</th>
            <th>Geplant</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </section>
  `
}

/**
 * Erzeugt ein vollständiges HTML-Dokument für die Geschenk-Liste.
 */
export function buildGiftsHtmlDocument({
  gifts = [],
  ideas = [],
  includeIdeas = false,
  exportedAt = new Date()
} = {}) {
  const exportedLabel = escapeHtml(exportedAt.toLocaleString('de-DE'))
  const ideasSection = includeIdeas ? renderIdeasSection(ideas) : ''

  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Geschenk-Manager – Export</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f8fafc;
      --card: #ffffff;
      --text: #0f172a;
      --muted: #475569;
      --border: #cbd5e1;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
    }
    .container {
      max-width: 980px;
      margin: 0 auto;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 28px;
    }
    h1 { margin: 0 0 6px; font-size: 24px; }
    h2 { margin: 28px 0 12px; font-size: 18px; }
    .meta { color: var(--muted); font-size: 14px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td {
      text-align: left;
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th { background: #f1f5f9; font-weight: 600; }
    .note { color: var(--muted); font-size: 12.5px; margin-top: 4px; }
    .empty { text-align: center; color: var(--muted); padding: 20px; }
    a { color: #0f4c81; text-decoration: none; }
    a:hover { text-decoration: underline; }
    @media print {
      body { background: #fff; padding: 0; }
      .container { border: none; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <main class="container">
    <h1>Geschenk-Liste</h1>
    <div class="meta">Exportiert am ${exportedLabel} · Anzahl Geschenke: ${gifts.length}</div>
    <section>
      <table>
        <thead>
          <tr>
            <th>Geschenk</th>
            <th>Person</th>
            <th>Anlass</th>
            <th>Datum</th>
            <th>Link</th>
          </tr>
        </thead>
        <tbody>${renderGiftRows(gifts)}</tbody>
      </table>
    </section>
    ${ideasSection}
  </main>
</body>
</html>`
}

/**
 * Löst den Download der HTML-Datei im Browser aus.
 */
export function downloadGiftsHtml({
  gifts = [],
  ideas = [],
  includeIdeas = false,
  filename
} = {}) {
  const html = buildGiftsHtmlDocument({ gifts, ideas, includeIdeas })
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  const dateStamp = new Date().toISOString().slice(0, 10)
  const link = document.createElement('a')
  link.href = url
  link.download = filename || `geschenke-liste-${dateStamp}.html`
  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
