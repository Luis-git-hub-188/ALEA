import {
  adminClient,
  escapeHtml,
  json,
  noContent,
  safeEqual
} from '../_shared/http.ts'
import {
  MAX_EMAILS_PER_RUN,
  MONTHS,
  birthdayFallsIn,
  birthdayReminderTarget,
  berlinToday,
  formatIso,
  isChristmasReminderDay
} from '../_shared/dates.ts'
import type { CalendarDate } from '../_shared/dates.ts'

const SENDER_NAME = 'Geschenk-Manager'

// Testmodus: Ein Body mit "email" beschränkt den Lauf auf dieses Konto.
// "date" (JJJJ-MM-TT) ersetzt das heutige Datum. Ohne "send": true werden
// die Mails nur zurückgegeben. Mit "send": true gehen sie mit [Test]-Betreff
// an das Konto, ohne Eintrag in email_logs. Der tägliche Cron-Lauf sendet
// einen leeren Body und ist davon nicht betroffen.
interface TestOptions {
  email: string
  date: CalendarDate | null
  send: boolean
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return noContent()
  if (request.method !== 'POST')
    return json({ error: 'Methode nicht erlaubt.' }, 405)

  const secret = Deno.env.get('CRON_SECRET') ?? ''
  const header = request.headers.get('Authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!secret || !safeEqual(token, secret)) return selfTest(request, token)

  const parsed = await readTestOptions(request)
  if ('error' in parsed) return json({ error: parsed.error }, 400)
  const test = parsed.options

  const apiKey = Deno.env.get('BREVO_API_KEY') ?? ''
  const sender = Deno.env.get('BREVO_SENDER_EMAIL') ?? ''
  if ((!test || test.send) && (!apiKey || !sender)) {
    return json({ ok: false, skipped: 'Brevo ist nicht konfiguriert.' })
  }

  const today = test?.date ?? berlinToday()
  const testInfo = test
    ? { test: true, dryRun: !test.send, date: today.iso }
    : {}
  const birthdayTarget = birthdayReminderTarget(today)
  const christmasDue = isChristmasReminderDay(today)
  if (!birthdayTarget && !christmasDue)
    return json({
      ok: true,
      sent: 0,
      reason: 'Kein fälliger Termin.',
      ...testInfo
    })

  const admin = adminClient()
  const { data: accounts, error } = await admin.rpc('list_reminder_accounts')
  if (error) return json({ error: 'Konten konnten nicht gelesen werden.' }, 500)
  const list = (accounts || []).filter(
    (account: { email: string }) =>
      !test || String(account.email).trim().toLowerCase() === test.email
  )
  if (test && !list.length)
    return json(
      {
        ok: false,
        ...testInfo,
        error:
          'Kein Konto mit dieser E-Mail, eingeschalteten Erinnerungen und bestätigter Adresse.'
      },
      404
    )
  if (!list.length) return json({ ok: true, sent: 0, skipped: 0 })

  const ids = list.map((account: { account_id: string }) => account.account_id)
  const context = await loadContext(admin, ids)
  const jobs: Array<{
    accountId: string
    email: string
    kind: string
    mail: Mail
  }> = []
  for (const account of list) {
    if (birthdayTarget) {
      const mail = birthdayMail(account.account_id, birthdayTarget, context)
      if (mail)
        jobs.push({
          accountId: account.account_id,
          email: account.email,
          kind: 'birthdays_next_month',
          mail
        })
    }
    if (christmasDue) {
      const mail = christmasMail(account.account_id, today.year, context)
      if (mail)
        jobs.push({
          accountId: account.account_id,
          email: account.email,
          kind: 'christmas',
          mail
        })
    }
  }

  if (test) {
    const note = jobs.length
      ? undefined
      : 'Für dieses Datum gibt es keine Mail: niemand hat im Folgemonat Geburtstag bzw. niemand steht auf der Weihnachtsliste.'
    if (!test.send) {
      const mails = jobs.map((job) => ({
        kind: job.kind,
        to: job.email,
        ...job.mail
      }))
      return json({ ok: true, ...testInfo, note, mails })
    }
    const results: Array<Record<string, unknown>> = []
    for (const job of jobs) {
      const result = await sendBrevo(apiKey, sender, job.email, {
        ...job.mail,
        subject: `[Test] ${job.mail.subject}`
      })
      results.push({
        kind: job.kind,
        to: job.email,
        status: result.status,
        detail: result.detail
      })
    }
    return json({ ok: true, ...testInfo, note, results })
  }

  const summary = { sent: 0, failed: 0, review: 0, skipped: 0, quota: false }
  for (const job of jobs) {
    if (summary.sent + summary.failed + summary.review >= MAX_EMAILS_PER_RUN)
      break
    const reserved = await reserve(admin, job.accountId, job.kind, today.iso)
    if (!reserved) {
      summary.skipped += 1
      continue
    }
    const result = await sendBrevo(apiKey, sender, job.email, job.mail)
    await admin
      .from('email_logs')
      .update({
        status: result.status,
        brevo_message_id: result.messageId,
        result_detail: result.detail,
        updated_at: new Date().toISOString()
      })
      .eq('id', reserved)
    summary[result.status] += 1
    if (result.quota) {
      summary.quota = true
      break
    }
  }
  return json({ ok: true, ...summary })
})

interface Mail {
  subject: string
  text: string
  html: string
}

// Testmail aus der App: Ein angemeldeter Nutzer bekommt die Geburtstagsmail
// für den nächsten Monat und den aktuellen Weihnachtsstatus sofort an die
// eigene Adresse. Andere Konten sind über diesen Weg nicht erreichbar.
async function selfTest(request: Request, token: string) {
  const denied = json({ error: 'Nicht berechtigt.' }, 401)
  if (!token) return denied
  let body: unknown = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  if (!body || (body as Record<string, unknown>).selfTest !== true)
    return denied

  const admin = adminClient()
  const { data, error } = await admin.auth.getUser(token)
  const user = data?.user
  if (error || !user) return denied
  if (!user.email || !user.email_confirmed_at)
    return json(
      { error: 'Bitte bestätige zuerst deine E-Mail-Adresse.' },
      400
    )

  const apiKey = Deno.env.get('BREVO_API_KEY') ?? ''
  const sender = Deno.env.get('BREVO_SENDER_EMAIL') ?? ''
  if (!apiKey || !sender)
    return json({ error: 'Der Mailversand ist nicht eingerichtet.' }, 503)

  const today = berlinToday()
  const target =
    today.month === 12
      ? { year: today.year + 1, month: 1 }
      : { year: today.year, month: today.month + 1 }
  const christmasYear =
    today.month === 12 && today.day > 24 ? today.year + 1 : today.year

  const context = await loadContext(admin, [user.id])
  const mails = [
    birthdayMail(user.id, target, context),
    christmasMail(user.id, christmasYear, context)
  ].filter((mail): mail is Mail => mail !== null)
  if (!mails.length)
    return json({
      ok: true,
      sent: 0,
      to: user.email,
      note: `Keine Inhalte: Im ${MONTHS[target.month - 1]} hat niemand Geburtstag und auf der Weihnachtsliste ${christmasYear} steht niemand.`
    })

  let sent = 0
  const failed: string[] = []
  for (const mail of mails) {
    const result = await sendBrevo(apiKey, sender, user.email, {
      ...mail,
      subject: `[Test] ${mail.subject}`
    })
    if (result.status === 'sent') sent += 1
    else failed.push(result.detail || result.status)
    if (result.quota) break
  }
  if (!sent)
    return json(
      { error: 'Die Testmail konnte nicht verschickt werden.', failed },
      502
    )
  return json({
    ok: true,
    sent,
    failed,
    to: user.email,
    subjects: mails.map((mail) => mail.subject)
  })
}

async function loadContext(
  admin: ReturnType<typeof adminClient>,
  ids: string[]
) {
  const [people, ideas, tasks, gifts, recipients, occasions] =
    await Promise.all([
      fetchIn(
        admin,
        'people',
        'account_id',
        ids,
        'id, account_id, name, birth_date'
      ),
      fetchIn(
        admin,
        'ideas',
        'account_id',
        ids,
        'id, account_id, person_id, occasion_id, title, procurement_status, target_year, archived_at'
      ),
      fetchIn(
        admin,
        'tasks',
        'account_id',
        ids,
        'id, idea_id, body, due_date, status'
      ),
      fetchIn(
        admin,
        'gifts',
        'account_id',
        ids,
        'id, account_id, person_id, occasion_id, title, gift_date'
      ),
      fetchIn(
        admin,
        'christmas_recipients',
        'account_id',
        ids,
        'account_id, person_id, year'
      ),
      fetchIn(
        admin,
        'occasions',
        'account_id',
        ids,
        'id, account_id, name, kind'
      )
    ])
  return { people, ideas, tasks, gifts, recipients, occasions }
}

async function readTestOptions(
  request: Request
): Promise<{ options: TestOptions | null } | { error: string }> {
  let body: unknown = {}
  try {
    const raw = await request.text()
    if (raw.trim()) body = JSON.parse(raw)
  } catch {
    return { error: 'Ungültiger JSON-Body.' }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return { error: 'Ungültiger JSON-Body.' }
  const fields = body as Record<string, unknown>
  if (!('email' in fields) && !('date' in fields) && !('send' in fields))
    return { options: null }

  const email =
    typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : ''
  if (!email) return { error: 'Der Testmodus braucht "email".' }
  let date: CalendarDate | null = null
  if (fields.date !== undefined) {
    date = parseIsoDate(fields.date)
    if (!date)
      return { error: '"date" muss ein gültiges Datum im Format JJJJ-MM-TT sein.' }
  }
  if (fields.send !== undefined && typeof fields.send !== 'boolean')
    return { error: '"send" muss true oder false sein.' }
  return { options: { email, date, send: fields.send === true } }
}

function parseIsoDate(value: unknown): CalendarDate | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null
  const [year, month, day] = value.split('-').map(Number)
  const check = new Date(Date.UTC(year, month - 1, day))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  )
    return null
  return { year, month, day, iso: value }
}

async function fetchIn(
  admin: ReturnType<typeof adminClient>,
  table: string,
  column: string,
  ids: string[],
  columns: string
) {
  const rows: Record<string, unknown>[] = []
  for (let index = 0; index < ids.length; index += 100) {
    const slice = ids.slice(index, index + 100)
    const { data, error } = await admin
      .from(table)
      .select(columns)
      .in(column, slice)
    if (error) throw error
    rows.push(...(data || []))
  }
  return rows
}

async function reserve(
  admin: ReturnType<typeof adminClient>,
  accountId: string,
  kind: string,
  scheduledFor: string
) {
  const { data, error } = await admin
    .from('email_logs')
    .insert({
      account_id: accountId,
      reminder_kind: kind,
      scheduled_for: scheduledFor,
      status: 'reserved'
    })
    .select('id')
    .maybeSingle()
  if (error) {
    if (error.code === '23505') return null
    throw error
  }
  return data?.id ?? null
}

function birthdayMail(
  accountId: string,
  target: { year: number; month: number },
  context: Record<string, Record<string, unknown>[]>
): Mail | null {
  const celebrating = context.people.filter(
    (person) =>
      person.account_id === accountId &&
      typeof person.birth_date === 'string' &&
      birthdayFallsIn(person.birth_date, target.year, target.month)
  )
  if (!celebrating.length) return null
  celebrating.sort((a, b) =>
    String(a.birth_date)
      .slice(8, 10)
      .localeCompare(String(b.birth_date).slice(8, 10))
  )
  const monthName = MONTHS[target.month - 1]
  const blocks = celebrating.map((person) => {
    const ideas = context.ideas.filter(
      (idea) =>
        idea.account_id === accountId &&
        idea.person_id === person.id &&
        !idea.archived_at
    )
    const birthdayIdeas = ideas.filter(
      (idea) => occasionKind(context, idea.occasion_id) === 'birthday'
    )
    const otherIdeas = ideas.filter(
      (idea) => occasionKind(context, idea.occasion_id) !== 'birthday'
    )
    const lines = [
      ...birthdayIdeas.map((idea) => ideaLine(idea)),
      ...otherIdeas.map((idea) => ideaLine(idea))
    ]
    return {
      title: `${person.name}, ${formatIso(birthdayOn(String(person.birth_date), target.year))}`,
      lines: lines.length ? lines : ['Noch keine Idee']
    }
  })
  return renderMail(
    `Geburtstage im ${monthName}`,
    `Geburtstage im ${monthName}`,
    blocks
  )
}

function christmasMail(
  accountId: string,
  year: number,
  context: Record<string, Record<string, unknown>[]>
): Mail | null {
  const marked = context.recipients.filter(
    (row) => row.account_id === accountId && row.year === year
  )
  if (!marked.length) return null
  const blocks = marked.map((row) => {
    const person = context.people.find((item) => item.id === row.person_id)
    const ideas = context.ideas.filter(
      (idea) =>
        idea.person_id === row.person_id &&
        !idea.archived_at &&
        idea.target_year === year &&
        occasionKind(context, idea.occasion_id) === 'christmas'
    )
    const gifts = context.gifts.filter(
      (gift) =>
        gift.person_id === row.person_id &&
        occasionKind(context, gift.occasion_id) === 'christmas' &&
        String(gift.gift_date).startsWith(String(year))
    )
    const lines = [
      ...gifts.map((gift) => `${gift.title} (Verschenkt)`),
      ...ideas.map((idea) => {
        const openTasks = context.tasks.filter(
          (task) => task.idea_id === idea.id && task.status === 'open'
        )
        const taskText = openTasks.length
          ? `; offene Aufgaben: ${openTasks.map((task) => task.body).join(', ')}`
          : ''
        return `${idea.title} (${idea.procurement_status === 'acquired' ? 'Besorgt' : 'Offen'})${taskText}`
      })
    ]
    return {
      title: String(person?.name || 'Person'),
      lines: lines.length ? lines : ['Noch keine Idee']
    }
  })
  return renderMail(
    `Weihnachtsplanung ${year}`,
    `Weihnachtsplanung ${year}`,
    blocks
  )
}

function occasionKind(
  context: Record<string, Record<string, unknown>[]>,
  occasionId: unknown
) {
  return (
    context.occasions.find((occasion) => occasion.id === occasionId)?.kind || ''
  )
}

function ideaLine(idea: Record<string, unknown>) {
  return `${idea.title} (${idea.procurement_status === 'acquired' ? 'Besorgt' : 'Offen'})`
}

function birthdayOn(birthIso: string, year: number) {
  const month = Number(birthIso.slice(5, 7))
  const day = Number(birthIso.slice(8, 10))
  if (month === 2 && day === 29) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
    return `${year}-${leap ? '02-29' : '02-28'}`
  }
  return `${year}-${birthIso.slice(5, 10)}`
}

function renderMail(
  subject: string,
  heading: string,
  blocks: Array<{ title: string; lines: string[] }>
): Mail {
  const text = [
    heading,
    '',
    ...blocks.flatMap((block) => [
      block.title,
      ...block.lines.map((line) => `- ${line}`),
      ''
    ])
  ].join('\n')
  const html = [
    `<h1>${escapeHtml(heading)}</h1>`,
    ...blocks.map((block) =>
      [
        `<h2>${escapeHtml(block.title)}</h2>`,
        '<ul>',
        ...block.lines.map((line) => `<li>${escapeHtml(line)}</li>`),
        '</ul>'
      ].join('')
    )
  ].join('')
  return { subject, text, html }
}

async function sendBrevo(
  apiKey: string,
  sender: string,
  email: string,
  mail: Mail
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json'
      },
      body: JSON.stringify({
        sender: { name: SENDER_NAME, email: sender },
        to: [{ email }],
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text
      }),
      signal: controller.signal
    })
    const body = await response.text()
    if (response.status === 402 || response.status === 429) {
      return {
        status: 'failed' as const,
        messageId: null,
        detail: body.slice(0, 500),
        quota: true
      }
    }
    if (!response.ok)
      return {
        status: 'failed' as const,
        messageId: null,
        detail: body.slice(0, 500),
        quota: false
      }
    let messageId: string | null = null
    try {
      const parsed = JSON.parse(body)
      messageId = parsed.messageId || parsed.messageid || null
    } catch {
      messageId = null
    }
    if (!messageId)
      return {
        status: 'review' as const,
        messageId: null,
        detail: 'Antwort ohne Nachrichten-ID',
        quota: false
      }
    return { status: 'sent' as const, messageId, detail: null, quota: false }
  } catch (error) {
    const detail =
      error instanceof Error && error.name === 'AbortError'
        ? 'Timeout'
        : 'Unklare Antwort'
    return { status: 'review' as const, messageId: null, detail, quota: false }
  } finally {
    clearTimeout(timer)
  }
}
