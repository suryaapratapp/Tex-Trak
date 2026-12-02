/** Colours buttons by what they do: Cancel, Close, Reject and the like in red; Confirm, Accept, Save and the like in green.
 *  It reads the button's own words, so every page follows the same rule without each button being changed by hand. */
const NO = /^(cancel|close|reject|decline|dismiss|not now|no thanks|no|discard|skip|skip for now|go back|keep editing|never mind)\b/i
const YES = /^(confirm|accept|approve|yes|ok|okay|done|allow|save|apply|looks good|received|mark as received)\b/i
const SKIP = '[role="tab"],[role="switch"],[role="checkbox"],[role="option"],[aria-pressed],[aria-selected]'

function tag(b: HTMLButtonElement) {
  if (b.matches(SKIP)) { b.removeAttribute('data-intent'); return }
  const t = (b.textContent ?? '').replace(/\s+/g, ' ').trim()
  const want = t && t.length <= 40 ? (NO.test(t) ? 'no' : YES.test(t) ? 'yes' : '') : ''
  if (want) { if (b.dataset.intent !== want) b.dataset.intent = want } else if (b.dataset.intent) b.removeAttribute('data-intent')
}
function scan(n: Node) {
  if (n instanceof HTMLButtonElement) tag(n)
  if (n instanceof HTMLElement) n.querySelectorAll('button').forEach(tag)
}

export function startIntentColours() {
  if (typeof document === 'undefined') return
  const pending = new Set<Node>(); let queued = false
  const flush = () => { queued = false; const all = [...pending]; pending.clear(); for (const n of all) if (n.isConnected) scan(n) }
  const add = (n: Node) => { pending.add(n); if (!queued) { queued = true; requestAnimationFrame(flush) } }
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'childList') m.addedNodes.forEach((n) => { if (n.nodeType === 1) add(n) }); const el = m.target instanceof Element ? m.target : m.target.parentElement; const b = el?.closest('button'); if (b) add(b) } }).observe(document.body, { childList: true, subtree: true, characterData: true })
  add(document.body)
}
