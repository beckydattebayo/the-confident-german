// Puts Ellen's own words on the homepage. Muse saves them through the app's connector; this reads
// them and swaps them into the matching data-t texts, adds the sections Ellen made, and puts the
// page's parts in her order. An empty text is taken off the page, with its box (data-w) if nothing is left in it.
// If they can't be read: the last ones we had, and failing that the words written in index.html.
const SUPABASE = 'https://iecfolftpzyxgzovuwgz.supabase.co'
const KEY = 'sb_publishable_teb2MU7lzt6bAzjuVuepQQ_GOxD1-wz' // public browser key, the same one the app ships
const FRESH = 30_000
const SAVED = 'https://wording.internal/last-good'
const PART_OF = { '#app': 'app', '#mystery-club': 'club', '#prices': 'prices', '#about': 'about' } // links to a part that's hidden are hidden too
let last = null, at = 0

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const words = (s) => esc(s).replace(/\*\*(.+?)\*\*/gs, '<strong>$1</strong>').replace(/\*(.+?)\*/gs, '<em>$1</em>').replace(/\r?\n/g, '<br>')
const plain = (s) => String(s).replace(/\*+/g, '').replace(/\s+/g, ' ')

const goes = (l) => (/^(https:\/\/|mailto:|#)\S+$/.test(l ?? '') ? l : null)

function extra(s) {
  const body = String(s.body).split(/\r?\n\s*\r?\n/).filter((p) => p.trim()).map((p) => `<p class="sub">${words(p.trim())}</p>`).join('')
  const button = s.button ? `<p class="extra-btn"><a class="btn btn-pop${goes(s.link) ? '' : ' book'}" href="${esc(goes(s.link) ?? '#')}">${words(s.button)}</a></p>` : ''
  return `<section class="pad extra"><div class="wrap center reveal"><h2>${words(s.heading)}</h2>${body}${button}</div></section>`
}

/** Puts the marked parts into Ellen's order. Parts her order doesn't know stay behind the one they follow. */
function arrange(html, order) {
  const part = /<!--\[([a-z]+)-->([\s\S]*?)<!--\]\1-->/g
  const found = new Map([...html.matchAll(part)].map((m) => [m[1], m[2]])), names = [...found.keys()]
  const now = [...new Set(order)].filter((n) => found.has(n))
  names.forEach((n, i) => { if (!now.includes(n)) now.splice(i ? now.indexOf(names[i - 1]) + 1 : 0, 0, n) })
  let i = 0
  return html.replace(part, () => found.get(now[i++]))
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
    const [w, sections, layout] = await Promise.all([
      get('wording?place=eq.website&select=key,value'),
      get('website_sections?place=eq.website&visible=eq.true&select=after,heading,body,button,link&order=position,created_at'),
      get('page_layout?place=eq.website&select=order,hidden'),
    ])
    last = { words: Object.fromEntries(w.map((r) => [r.key, r.value])), sections, layout: layout[0] }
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
    const order = mine.layout?.order ?? [], off = mine.layout?.hidden ?? []
    const res = new HTMLRewriter()
      .on('[data-w]', { element(el) {
        if (el.getAttribute('data-w').split(' ').every((k) => w(k) === '')) el.setAttribute('hidden', '')
      } })
      .on('a[href^="#"]', { element(el) {
        if (!off.includes(PART_OF[el.getAttribute('href')])) return
        if (el.hasAttribute('data-inline')) { el.removeAttribute('href'); el.removeAttribute('style') } // mid-sentence: keep the words
        else el.setAttribute('hidden', '')
      } })
      .on('[data-t]', { element(el) {
        const v = w(el.getAttribute('data-t'))
        if (v === undefined) return
        if (v === '') el.setAttribute('hidden', '')
        else if (el.tagName === 'meta') el.setAttribute('content', plain(v))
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
        const name = el.getAttribute('data-s'), added = mine.sections.filter((s) => s.after === name).map(extra).join('')
        if (off.includes(name)) el.setAttribute('hidden', '')
        if (!order.includes(name)) { if (added) el.after(added, { html: true }); return }
        el.before(`<!--[${name}-->`, { html: true })
        el.after(`${added}<!--]${name}-->`, { html: true })
      } })
      .transform(out)
    return order.length ? new Response(arrange(await res.text(), order), res) : res
  },
}
