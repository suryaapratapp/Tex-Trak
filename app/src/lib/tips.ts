/** Hover text for buttons and links. Every button and link that has none gets a short plain explanation:
 *  icon-only ones are named from their label, the others from the list below. Anything with its own title is left alone. */
const TIPS: [RegExp, string][] = [
  [/^sign in\b/i, 'Sign in to your Tex-Trak account'], [/^sign out\b/i, 'Sign out. Anything saved but not yet sent stays on this device'],
  [/^(save|save changes)\b/i, 'Save what you have entered'], [/^(cancel|close|not now|no thanks)\b/i, 'Close this without making changes'], [/^(confirm|yes|ok|okay|done)\b/i, 'Confirm and carry on'],
  [/^(accept|approve|received|mark as received)\b/i, 'Accept this and record it'], [/^(reject|decline)\b/i, 'Reject this and say why'],
  [/^add\b|^new\b|^create\b/i, 'Add a new one'], [/^edit\b/i, 'Change the details'], [/^(delete|remove)\b/i, 'Remove this. You will be asked to confirm first'],
  [/^(print|print or save as pdf)\b/i, 'Print this, or save it as a PDF'], [/excel|\.xlsx/i, 'Download or use an Excel file'], [/csv/i, 'Download or use a CSV file'], [/^export\b|^download\b/i, 'Download this as a file'], [/^import\b|^upload\b/i, 'Bring in a file you already have'],
  [/^back\b|^all locations\b|^go back\b/i, 'Go back to the previous screen'], [/^next\b|^continue\b/i, 'Go to the next step'], [/^refresh\b|^reload\b/i, 'Get the latest information'],
  [/^(hang|hang it now|hang them now|hang a curtain|install)\b/i, 'Scan a curtain and put it in a bay'], [/^take down\b|^go to take down/i, 'Scan a curtain, say why it came down, and swap it'],
  [/^ward chart\b/i, 'See every bay on this location'], [/^dashboard\b/i, 'See the summary for this location'], [/^set up wards/i, 'Add or change wards, rooms and bays'], [/^generate qr|^make labels/i, 'Make QR labels to print and stick on curtains'],
  [/^scan\b/i, 'Scan a code with the camera or type it in'], [/^camera\b/i, 'Scan with the camera'], [/^allow\b/i, 'Allow this'], [/^search\b/i, 'Search'], [/^menu\b/i, 'Open the menu'], [/^more\b/i, 'See the other pages'],
  [/^(tell|contact|email)\b|surya@circai/i, 'Email Tex-Trak support'], [/^filter\b/i, 'Narrow the list'], [/^(clear|reset)\b/i, 'Clear what you chose'], [/^view\b|^open\b|^see\b|^show\b/i, 'Open the details'], [/^send\b/i, 'Send this now'], [/^book\b/i, 'Book this'], [/^help\b/i, 'Open the guide'],
]
const SKIP_TEXT = 40
function tip(el: HTMLElement) {
  if (el.hasAttribute('title') || el.closest('[data-no-tip]')) return
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  const label = el.getAttribute('aria-label')?.trim()
  const t = !text || text.length < 2 ? label : TIPS.find(([re]) => re.test(text))?.[1] ?? (label && label.toLowerCase() !== text.toLowerCase() ? label : undefined)
  if (t && text.length <= SKIP_TEXT * 3) el.setAttribute('title', t)
}
const SEL = 'button:not([disabled]),a[href],[role="button"],summary,select,[role="tab"]'
function scan(n: Node) {
  if (!(n instanceof HTMLElement)) return
  if (n.matches(SEL)) tip(n)
  n.querySelectorAll<HTMLElement>(SEL).forEach(tip)
}
export function startTips() {
  if (typeof document === 'undefined') return
  const pending = new Set<Node>(); let queued = false
  const flush = () => { queued = false; const all = [...pending]; pending.clear(); for (const n of all) if (n.isConnected) scan(n) }
  new MutationObserver((ms) => { for (const m of ms) m.addedNodes.forEach((n) => { if (n.nodeType === 1) { pending.add(n); if (!queued) { queued = true; requestAnimationFrame(flush) } } }) }).observe(document.body, { childList: true, subtree: true })
  pending.add(document.body); queued = true; requestAnimationFrame(flush)
}
