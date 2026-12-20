import { formatDate } from '../lib/format.js'
import {
  deleteAccount,
  deleteShare,
  explain,
  revokeShare,
  setReminder
} from '../data/api.js'
import { sendTestReminder } from '../data/reminders.js'
import { setFlash, supabase } from '../lib/supabase.js'
import { navigate } from '../lib/router.js'
import { button, el } from '../ui/dom.js'
import { confirmDialog, showToast } from '../ui/feedback.js'

export function renderSettings(outlet, { user, profile, shares }, reload) {
  const confirmed = Boolean(user.email_confirmed_at || user.confirmed_at)
  const reminder = el('input', {
    id: 'reminder-enabled',
    type: 'checkbox',
    checked: profile.reminder_enabled
  })
  reminder.addEventListener('change', async () => {
    try {
      await setReminder(reminder.checked)
      showToast(
        reminder.checked
          ? 'Erinnerungen aktiviert.'
          : 'Erinnerungen ausgeschaltet.'
      )
    } catch (error) {
      reminder.checked = !reminder.checked
      showToast(explain(error))
    }
  })
  const testMail = button('Testmail an mich senden', {
    class: 'btn',
    onClick: async () => {
      testMail.disabled = true
      try {
        const result = await sendTestReminder()
        showToast(
          result.sent
            ? `Testmail an ${result.to} verschickt: ${result.subjects.join(', ')}.`
            : result.note || 'Es gab nichts zu verschicken.'
        )
      } catch (error) {
        showToast(explain(error))
      } finally {
        setTimeout(() => {
          testMail.disabled = false
        }, 30000)
      }
    }
  })
  testMail.disabled = !confirmed
  const confirmation = el('input', {
    id: 'delete-confirmation',
    type: 'email',
    autocomplete: 'off'
  })
  const deleteError = el('p', {
    class: 'banner banner-error',
    role: 'alert',
    hidden: true
  })
  const deleteForm = el('form', { class: 'stack', novalidate: true }, [
    el('label', { class: 'field' }, [
      'Zur Bestätigung die E-Mail-Adresse eingeben (Pflichtfeld)',
      confirmation
    ]),
    deleteError,
    el('button', { class: 'btn btn-danger', type: 'submit' }, [
      'Konto endgültig löschen'
    ])
  ])
  deleteForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    deleteError.hidden = true
    if (
      confirmation.value.trim().toLowerCase() !==
      String(user.email || '').toLowerCase()
    ) {
      deleteError.hidden = false
      deleteError.textContent =
        'Die Eingabe stimmt nicht mit der E-Mail-Adresse des Kontos überein.'
      return
    }
    const ok = await confirmDialog({
      title: 'Konto löschen',
      body: 'Personen, Ideen, Bilder, Freigaben und das Konto werden gelöscht. Das lässt sich nicht rückgängig machen.',
      confirmLabel: 'Konto löschen',
      danger: true
    })
    if (!ok) return
    try {
      await deleteAccount(confirmation.value.trim())
      setFlash('Dein Konto wurde gelöscht.')
      navigate('/anmelden')
    } catch (error) {
      deleteError.hidden = false
      deleteError.textContent = explain(error)
    }
  })

  outlet.append(
    el('h1', {}, ['Einstellungen']),
    el('section', { class: 'card stack' }, [
      el('h2', {}, ['Konto']),
      el('p', {}, [user.email || 'Keine E-Mail hinterlegt']),
      el('p', { class: 'meta' }, [
        confirmed
          ? 'E-Mail bestätigt'
          : 'E-Mail noch nicht bestätigt. Erinnerungen werden erst danach verschickt.'
      ])
    ]),
    el('section', { class: 'card stack' }, [
      el('h2', {}, ['Erinnerungen']),
      el('label', { class: 'check' }, [
        reminder,
        el('span', {}, ['E-Mail-Erinnerungen für dieses Konto aktivieren'])
      ]),
      el('p', { class: 'field-hint' }, [
        'Geburtstage am 1. des Monats für den Folgemonat, Weihnachten am 1., 8., 15. und 22. Dezember. Der Versand läuft nur, wenn das Projekt dafür eingerichtet ist.'
      ]),
      testMail,
      el('p', { class: 'field-hint' }, [
        'Schickt die Geburtstagsmail für den nächsten Monat und den aktuellen Weihnachtsstatus sofort an deine Adresse. Der Betreff beginnt mit [Test].'
      ])
    ]),
    el('section', { class: 'card stack' }, [
      el('h2', {}, ['Freigabelinks']),
      shares.length
        ? el(
            'ul',
            { class: 'stack' },
            shares.map((share) => shareItem(share, reload))
          )
        : el('p', {}, ['Noch keine Freigabe erstellt.'])
    ]),
    el('section', { class: 'card stack' }, [
      el('h2', {}, ['Abmeldung']),
      button('Abmelden', {
        class: 'btn',
        onClick: async () => {
          await supabase.auth.signOut()
        }
      })
    ]),
    el('section', { class: 'card stack danger-zone' }, [
      el('h2', {}, ['Konto löschen']),
      el('p', {}, [
        'Damit werden alle Personen, Ideen, Bilder und Freigaben dieses Kontos entfernt.'
      ]),
      deleteForm
    ])
  )
}

function shareItem(share, reload) {
  const active =
    !share.revoked_at && new Date(share.expires_at).getTime() > Date.now()
  const titles = share.items.map((item) => item.idea?.title).filter(Boolean)
  return el('li', { class: 'overview-block stack' }, [
    el('p', {}, [
      active ? 'Aktiv' : share.revoked_at ? 'Widerrufen' : 'Abgelaufen'
    ]),
    el('p', { class: 'meta' }, [`Gültig bis ${formatDate(share.expires_at)}`]),
    el('p', {}, [
      titles.length ? titles.join(', ') : 'Keine Ideen mehr zugeordnet'
    ]),
    el('div', { class: 'row-actions' }, [
      active
        ? button('Widerrufen', {
            onClick: async () => {
              try {
                await revokeShare(share.id)
                await reload()
              } catch (error) {
                showToast(explain(error))
              }
            }
          })
        : null,
      button('Entfernen', {
        class: 'btn btn-danger',
        onClick: async () => {
          const ok = await confirmDialog({
            title: 'Freigabe entfernen',
            body: 'Der Link funktioniert danach nicht mehr.',
            confirmLabel: 'Entfernen',
            danger: true
          })
          if (!ok) return
          try {
            await deleteShare(share.id)
            await reload()
          } catch (error) {
            showToast(explain(error))
          }
        }
      })
    ])
  ])
}
