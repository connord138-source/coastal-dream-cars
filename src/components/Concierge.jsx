import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { TLink } from '../lib/motion'
import { SITE } from '../lib/site'
import { askConcierge } from '../lib/store'

const KEY = 'cdc.concierge'
const HELLO = 'Hi, I am the Coastal Dream Cars concierge, an AI assistant. Ask me about any car on the lot, or tell me what you are looking for.'

// The concierge writes car links as /inventory/<slug>; turn those into real links.
function Rich({ text }) {
  return text.split(/(\/(?:inventory\/[a-z0-9-]+|sell-your-car|inventory|contact))/g).map((part, i) =>
    (/^\/(inventory|sell-your-car|contact)/.test(part) ? <TLink key={i} to={part}>{part.startsWith('/inventory/') ? 'view this car' : part.slice(1).replace(/-/g, ' ')}</TLink> : part))
}

/** The site's chat with the concierge. The conversation lives on the server; this keeps its id for the visit. */
export default function Concierge() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [log, setLog] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useRef(null)
  const end = useRef(null)
  const input = useRef(null)

  // Pick the conversation back up if the visitor reloads or moves between pages.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null')
      if (saved) { id.current = saved.id; setLog(saved.log) }
    } catch { /* storage unavailable: start fresh */ }
  }, [])
  useEffect(() => {
    try { if (log.length) sessionStorage.setItem(KEY, JSON.stringify({ id: id.current, log })) } catch { /* ignore */ }
    end.current?.scrollIntoView({ block: 'end' })
  }, [log, busy])
  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const send = async (e) => {
    e.preventDefault()
    const said = draft.trim()
    if (!said || busy) return
    setDraft('')
    setLog((l) => [...l, { from: 'you', text: said }])
    setBusy(true)
    try {
      const r = await askConcierge({ conversation_id: id.current, message: said, page: pathname })
      if (r.conversation_id) id.current = r.conversation_id
      setLog((l) => [...l, { from: 'concierge', text: r.reply }])
    } catch {
      setLog((l) => [...l, { from: 'concierge', text: `I could not reach the showroom's system. Please call ${SITE.phone}.` }])
    }
    setBusy(false)
  }

  return (
    <>
      <button className={`chat-launch ${open ? 'open' : ''}`} aria-expanded={open} aria-controls="concierge" onClick={() => setOpen(!open)}>
        {open ? 'Close' : 'Ask the concierge'}
      </button>
      <section id="concierge" className={`chat ${open ? 'on' : ''}`} aria-label="Concierge chat" inert={!open} data-lenis-prevent>
        <header>
          <b>Concierge</b>
          <span className="hud">AI assistant · the team sees this chat</span>
        </header>
        <div className="chat-log" role="log" aria-live="polite">
          <p className="msg concierge">{HELLO}</p>
          {log.map((m, i) => <p key={i} className={`msg ${m.from}`}>{m.from === 'concierge' ? <Rich text={m.text} /> : m.text}</p>)}
          {busy && <p className="msg concierge typing" aria-label="The concierge is typing"><i /><i /><i /></p>}
          <span ref={end} />
        </div>
        <form onSubmit={send}>
          <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask about a car" aria-label="Your message" maxLength={1500} />
          <button className="btn sm" disabled={busy || !draft.trim()}>Send</button>
        </form>
      </section>
    </>
  )
}
