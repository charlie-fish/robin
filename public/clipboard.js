// Native paste events supply text without requesting permission to read the
// clipboard. Keep a tab-local copy for browsers that omit paste on buttons.
let lastCopy = ''

export function forgetRows() {
  lastCopy = ''
}

export async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Older browsers and non-HTTPS local servers can still handle a copy event.
    let written = false
    const copy = (event) => {
      if (!event.clipboardData) return
      event.preventDefault()
      event.clipboardData.setData('text/plain', text)
      written = true
    }
    document.addEventListener('copy', copy)
    try {
      if (!document.execCommand?.('copy') || !written) throw new Error()
    } catch {
      throw new Error('Clipboard access is blocked. Allow copying and try again. No rows were changed.')
    } finally {
      document.removeEventListener('copy', copy)
    }
  }
  lastCopy = text
}

export async function readClipboard() {
  try {
    return await navigator.clipboard.readText()
  } catch {
    if (lastCopy) return lastCopy
    throw new Error('Clipboard access is blocked. Select a row and paste with Ctrl+V or ⌘V.')
  }
}
