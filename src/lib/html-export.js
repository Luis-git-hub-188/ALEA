const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]))

const safeHref = (url) => {
  if (!url) return ''
  const s = String(url).trim()
  return /^https?:\/\//i.test(s) ? esc(s) : ''
}

const fmtDate = (d) => {
  if (!d) return '-'
  const t = new Date(d)
  return Number.isNaN(t.getTime()) ? esc(d) : t.toLocaleDateString('de-DE')
}

function giftRow(g) {
  const href = safeHref(g.link)
  const link = href ? `<a href="${href}" target="_blank" rel="noopener">Link</a>` : '-'
  const note = g.note ? `<div class="note">${esc(g.note)}</div>` : ''
  return `<tr>
    <td>${esc(g.title || 'Ohne Titel')}${note}</td>
    <td>${esc(g.person?.name || '-')}</td>
    <td>${esc(g.occasion?.name || '-')}</td>
    <td>${fmtDate(g.gift_date)}</td>
    <td>${link}</td>
  </tr>`
}

export function buildGiftsHtml(gifts = [], exportedAt = new Date()) {
  const rows = gifts.length
    ? gifts.map(giftRow).join('\n')
    : '<tr><td colspan="5">Keine Einträge</td></tr>'

  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <title>Geschenke-Export</title>
  <style>
    body { font-family: sans-serif; margin: 24px; color: #111; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    p { color: #555; font-size: 13px; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { border-bottom: 1px solid #ddd; padding: 8px; text-align: left; vertical-align: top; }
    th { background: #f5f5f5; }
    .note { color: #555; font-size: 12px; margin-top: 2px; }
  </style>
</head>
<body>
  <h1>Geschenke</h1>
  <p>Stand: ${esc(exportedAt.toLocaleString('de-DE'))} · ${gifts.length} Einträge</p>
  <table>
    <thead>
      <tr><th>Titel</th><th>Person</th><th>Anlass</th><th>Datum</th><th>Link</th></tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
</body>
</html>`
}

export function exportGiftsHtml(gifts = []) {
  const blob = new Blob([buildGiftsHtml(gifts)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `geschenke-${new Date().toISOString().slice(0, 10)}.html`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
