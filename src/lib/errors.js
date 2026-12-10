export function userError(error) {
  const code = error?.code || ''
  const raw = String(error?.message || error?.details || '').trim()
  if (code === '23505' || /duplicate key/i.test(raw)) {
    if (/occasions_unique_name/i.test(raw))
      return 'Diesen Anlassnamen gibt es bereits.'
    if (/christmas_recipients/i.test(raw))
      return 'Die Person ist für dieses Jahr schon vorgemerkt.'
    if (/gifts_one_source_idea/i.test(raw))
      return 'Für diese Idee gibt es bereits einen Geschenkeintrag.'
    return 'Dieser Eintrag ist bereits vorhanden.'
  }
  if (/invalid login credentials/i.test(raw))
    return 'E-Mail oder Passwort ist nicht korrekt.'
  if (/email not confirmed/i.test(raw))
    return 'Bitte bestätige zuerst deine E-Mail. Schau in dein Postfach.'
  if (/user already registered/i.test(raw))
    return 'Für diese E-Mail gibt es schon ein Konto. Melde dich an.'
  if (/password/i.test(raw) && /at least|weak|short/i.test(raw)) {
    return 'Das Passwort muss mindestens 8 Zeichen lang sein.'
  }
  if (/row-level security|permission denied|42501/i.test(raw))
    return 'Diese Aktion ist nicht erlaubt.'
  if (/JWT|PGRST/i.test(raw))
    return 'Die Sitzung ist abgelaufen. Bitte melde dich erneut an.'
  const line = raw
    .replace(/^.*ERROR:\s*/i, '')
    .split('\n')[0]
    .trim()
  if (line && line.length < 240 && !/sql|schema|function/i.test(line))
    return line
  return 'Die Aktion ist fehlgeschlagen. Bitte versuche es erneut.'
}
