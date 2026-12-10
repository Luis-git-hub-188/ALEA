export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    if (key === 'class') node.className = value
    else if (key === 'dataset') {
      for (const [dataKey, dataValue] of Object.entries(value))
        node.dataset[dataKey] = String(dataValue)
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value)
    } else if (
      key === 'value' ||
      key === 'checked' ||
      key === 'disabled' ||
      key === 'readOnly'
    ) {
      node[key] = value
    } else node.setAttribute(key, value === true ? '' : String(value))
  }
  append(node, children)
  return node
}

export function append(node, children) {
  const list = Array.isArray(children) ? children : [children]
  for (const child of list) {
    if (child == null || child === false) continue
    if (Array.isArray(child)) append(node, child)
    else
      node.append(
        child instanceof Node ? child : document.createTextNode(String(child))
      )
  }
  return node
}

export function replace(node, children) {
  node.replaceChildren()
  return append(node, children)
}

export function button(label, attrs = {}, icon) {
  return el(
    'button',
    { type: 'button', ...attrs },
    icon ? [icon, label] : [label]
  )
}

export function routeLink(path, content, attrs = {}) {
  const href = path.startsWith('#')
    ? path
    : `#${path.startsWith('/') ? path : `/${path}`}`
  return el(
    'a',
    { href, ...attrs },
    Array.isArray(content) ? content : [content]
  )
}
