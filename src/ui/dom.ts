export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

/** A lamp, lit once its part is done. */
export const lamp = (lit = false): HTMLElement => el('i', lit ? 'lamp on' : 'lamp')

export function button(text: string, onClick: () => void, className = ''): HTMLButtonElement {
  const node = el('button', className, text)
  node.type = 'button'
  node.addEventListener('click', onClick)
  return node
}
