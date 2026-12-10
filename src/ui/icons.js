const SVG = 'http://www.w3.org/2000/svg'

function icon(paths) {
  const node = document.createElementNS(SVG, 'svg')
  node.setAttribute('viewBox', '0 0 24 24')
  node.setAttribute('aria-hidden', 'true')
  node.setAttribute('class', 'icon')
  for (const value of paths) {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', value)
    node.append(path)
  }
  return node
}

export const icons = {
  home: () =>
    icon(['M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z']),
  people: () =>
    icon([
      'M8 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
      'M16.5 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
      'M3.5 19c.6-2.4 2.4-3.5 4.5-3.5s3.9 1.1 4.5 3.5',
      'M14 15.6c1.4-.4 2.8-.1 4 .8.8.6 1.4 1.5 1.7 2.6'
    ]),
  gift: () =>
    icon([
      'M4 11h16v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z',
      'M3 8h18v3H3z',
      'M12 8v12',
      'M12 8c-1.5-2.5-4.5-3-4.5-1S10 8 12 8z',
      'M12 8c1.5-2.5 4.5-3 4.5-1S14 8 12 8z'
    ]),
  more: () => icon(['M5 7h14M5 12h14M5 17h14']),
  calendar: () => icon(['M5 6h14v13H5z', 'M8 4v4M16 4v4M5 10h14']),
  plus: () => icon(['M12 5v14M5 12h14'])
}
