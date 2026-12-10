import { button, el } from './dom.js'

export function loadingLine(text = 'Wird geladen …') {
  return el('p', { class: 'status-line', role: 'status' }, [text])
}

export function errorBanner(text, onRetry) {
  return el('div', { class: 'banner banner-error', role: 'alert' }, [
    el('p', {}, [text]),
    onRetry ? button('Erneut versuchen', { onClick: onRetry }) : null
  ])
}

export function infoBanner(text) {
  return el('div', { class: 'banner', role: 'status' }, [el('p', {}, [text])])
}

export function emptyState(text, action) {
  return el('div', { class: 'empty' }, [el('p', {}, [text]), action || null])
}

export function fieldError(id) {
  return el('p', { class: 'field-error', id: `${id}-error`, hidden: true })
}

export function setFieldError(input, message) {
  const field = input.closest('.field')
  const error = field?.querySelector('.field-error')
  if (!error) return
  if (message) {
    error.hidden = false
    error.textContent = message
    input.setAttribute('aria-invalid', 'true')
    input.setAttribute('aria-describedby', error.id)
  } else {
    error.hidden = true
    error.textContent = ''
    input.removeAttribute('aria-invalid')
  }
}

export function showToast(message) {
  let region = document.querySelector('#toasts')
  if (!region) {
    region = el('div', { id: 'toasts', 'aria-live': 'polite' })
    document.body.append(region)
  }
  const item = el('p', { class: 'toast', role: 'status' }, [message])
  region.append(item)
  window.setTimeout(() => item.remove(), 4200)
}

export function confirmDialog({ title, body, confirmLabel, danger = false }) {
  const dialog = el('dialog', { class: 'modal' })
  const form = el('form', { method: 'dialog', class: 'stack' }, [
    el('h2', {}, [title]),
    el('p', {}, [body]),
    el('div', { class: 'row-actions' }, [
      el(
        'button',
        { type: 'submit', value: 'cancel', class: 'btn btn-secondary' },
        ['Abbrechen']
      ),
      el(
        'button',
        {
          type: 'submit',
          value: 'confirm',
          class: danger ? 'btn btn-danger' : 'btn'
        },
        [confirmLabel]
      )
    ])
  ])
  dialog.append(form)
  document.body.append(dialog)
  dialog.showModal()
  return new Promise((resolve) => {
    dialog.addEventListener(
      'close',
      () => {
        const confirmed = dialog.returnValue === 'confirm'
        dialog.remove()
        resolve(confirmed)
      },
      { once: true }
    )
  })
}
