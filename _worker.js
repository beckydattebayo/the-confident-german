// Puts Ellen's own words on the homepage. Muse saves them through the app's connector; this reads
// them and swaps them into the matching data-t texts, and adds the sections Ellen made.
// If they can't be read: the last ones we had, and failing that the words written in index.html.
const SUPABASE = 'https://iecfolftpzyxgzovuwgz.supabase.co'
const KEY = 'sb_publishable_teb2MU7lzt6bAzjuVuepQQ_GOxD1-wz' // public browser key, the same one the app ships
const FRESH = 30_000
const SAVED = 'https://wording.internal/last-good'
let last = null, at = 0

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const words = (s) => esc(s).replace(/\*\*(.+?)\*\*/gs, '<strong>$1</strong>').replace(/\*(.+?)\*/gs, '<em>$1</em>').replace(/\r?\n/g, '<br>')
const plain = (s) => String(s).replace(/\*+/g, '').replace(/\s+/g, ' ')

function extra(s) {
  const body = String(s.body).split(/\r?\n\s*\r?\n/).filter((p) => p.trim()).map((p) => `<p class="sub">${words(p.trim())}</p>`).join('')
  const button = s.button ? `<p class="extra-btn"><a class="btn btn-pop book" href="#">${words(s.button)}</a></p>` : ''
  return `<section class="pad extra"><div class="wrap center reveal"><h2>${words(s.heading)}</h2>${body}${button}</div></section>`
}

async function read(env, ctx) {
  if (last && Date.now() - at < FRESH) return last
  const base = env.SUPABASE_URL || SUPABASE
  const get = async (path) => {
    const r = await fetch(`${base}/rest/v1/${path}`, { headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY || KEY }, signal: AbortSignal.timeout(1500) })
    if (!r.ok) throw new Error(`wording ${r.status}`)
    return r.json()
  }
  try {
    const [w, sections] = await Promise.all([
      get('wording?place=eq.website&select=key,value'),
      get('website_sections?visible=eq.true&select=after,heading,body,button&order=position,created_at'),
    ])
    last = { words: Object.fromEntries(w.map((r) => [r.key, r.value])), sections }
    ctx.waitUntil(caches.default.put(SAVED, Response.json(last, { headers: { 'Cache-Control': 'max-age=2592000' } })))
  } catch (e) {
    console.log(String(e))
    last ??= await caches.default.match(SAVED).then((r) => r?.json()).catch(() => null) ?? { words: {}, sections: [] }
  }
  at = Date.now()
  return last
}

export default {
  async fetch(request, env, ctx) {
    // Always the whole page: "not modified" would hide a change to the words.
    const headers = new Headers(request.headers)
    headers.delete('If-None-Match'); headers.delete('If-Modified-Since')
    const [page, mine] = await Promise.all([env.ASSETS.fetch(new Request(request, { headers })), read(env, ctx)])
    if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html')) return page
    const out = new Response(page.body, page)
    out.headers.delete('ETag'); out.headers.delete('Last-Modified')
    const w = (k) => (Object.hasOwn(mine.words, k) ? mine.words[k] : undefined)
    return new HTMLRewriter()
      .on('[data-t]', { element(el) {
        const v = w(el.getAttribute('data-t'))
        if (v === undefined) return
        if (el.tagName === 'meta') el.setAttribute('content', plain(v))
        else if (el.tagName === 'title') el.setInnerContent(plain(v))
        else el.setInnerContent(words(v), { html: true })
      } })
      .on('[data-tape]', { element(el) {
        const v = w('tape')
        if (v === undefined) return
        const half = `<span class="type">${`${esc(plain(v))} &nbsp;✕&nbsp; `.repeat(8)}</span>`
        el.setInnerContent(half + half, { html: true })
      } })
      .on('[data-s]', { element(el) {
        const added = mine.sections.filter((s) => s.after === el.getAttribute('data-s')).map(extra).join('')
        if (added) el.after(added, { html: true })
      } })
      .transform(out)
  },
}
