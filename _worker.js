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

/** A section's text: paragraphs, "### " small headings, "- " bullets, [words](address) links, ![what it shows](photo), and "---" lines that split it into cards. */
const pic = (u) => (/^(img\/[\w./-]+|https:\/\/[\w.-]+\/storage\/v1\/object\/public\/site-images\/[\w.-]+)$/.test(u) && !u.includes('..') ? u : null)
const line = (s) => words(s)
  .replace(/!\[([^\]]*)\]\(([^()\s<>]+)\)/g, (all, alt, u) => (pic(u) ? `<img src="${u}" alt="${alt.replace(/<[^>]*>/g, '')}" loading="lazy">` : all))
  .replace(/\[([^\]]+)\]\(([^()\s<>]+)\)/g, (all, t, u) => (goes(u) ? `<a href="${u}">${t}</a>` : all))
function rich(text) {
  return String(text).split(/\r?\n\s*\r?\n/).filter((p) => p.trim()).map((p) => {
    let html = '', para = [], list = []
    const flush = () => {
      if (para.length) { const h = line(para.join('\n').trim()); html += /^<img [^>]*>$/.test(h) ? h : `<p class="sub">${h}</p>` }
      if (list.length) html += `<ul>${list.map((l) => `<li>${line(l)}</li>`).join('')}</ul>`
      para = []; list = []
    }
    for (const l of p.trim().split(/\r?\n/)) {
      if (l.startsWith('### ')) { flush(); html += `<h3>${line(l.slice(4))}</h3>` }
      else if (l.startsWith('- ')) { if (para.length) flush(); list.push(l.slice(2)) }
      else { if (list.length) flush(); para.push(l) }
    }
    flush()
    return html
  }).join('')
}
function body(text) {
  const parts = String(text).split(/^\s*---+\s*$/m).filter((p) => p.trim())
  return parts.length > 1 ? `<div class="extra-cards">${parts.map((p) => `<div class="extra-card">${rich(p)}</div>`).join('')}</div>` : rich(text)
}
const idOf = (s) => `s-${String(s.id).slice(0, 8)}`

function extra(s) {
  const button = s.button ? `<p class="extra-btn"><a class="btn btn-pop${goes(s.link) ? '' : ' book'}" href="${esc(goes(s.link) ?? '#')}">${words(s.button)}</a></p>` : ''
  return `<section class="pad extra" id="${idOf(s)}"><div class="wrap center reveal"><h2>${words(s.heading)}</h2>${body(s.body)}${button}</div></section>`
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

/** The look behind a preview link from Ellen's Approvals page. Nobody else has its address. */
async function draft(env, id) {
  const r = await fetch(`${env.SUPABASE_URL || SUPABASE}/rest/v1/rpc/design_draft`, { method: 'POST', headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY || KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ draft_id: id, page: 'website' }), signal: AbortSignal.timeout(5000) }).catch(() => null)
  return r?.ok ? r.json() : null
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
    const [w, sections, layout, design] = await Promise.all([
      get('wording?place=eq.website&select=key,value'),
      get('website_sections?place=eq.website&visible=eq.true&select=id,after,heading,body,button,link&order=position,created_at'),
      get('page_layout?place=eq.website&select=order,hidden'),
      get('page_design?place=eq.website&select=design'),
    ])
    last = { words: Object.fromEntries(w.map((r) => [r.key, r.value])), sections, layout: layout[0], design: design[0]?.design }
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
    const id = new URL(request.url).searchParams.get('preview'), preview = /^[0-9a-f-]{36}$/i.test(id ?? '')
    const [page, mine, wanted] = await Promise.all([env.ASSETS.fetch(new Request(request, { headers })), read(env, ctx), preview ? draft(env, id) : null])
    if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html')) return page
    const out = new Response(page.body, page)
    out.headers.delete('ETag'); out.headers.delete('Last-Modified')
    const look = (wanted ?? mine).design ?? {}, nonce = crypto.randomUUID()
    if (preview) { out.headers.set('Cache-Control', 'no-store'); out.headers.set('X-Robots-Tag', 'noindex') }
    const csp = out.headers.get('Content-Security-Policy')
    if (csp) out.headers.set('Content-Security-Policy', csp.replace("style-src 'self'", `style-src 'self' 'nonce-${nonce}'`).replace("img-src 'self'", `img-src 'self' ${env.SUPABASE_URL || SUPABASE}`))
    const css = (preview ? '.preview-note{position:fixed;z-index:999;left:50%;bottom:16px;transform:translateX(-50%);width:max-content;max-width:92vw;background:#1a1a1a;color:#fff;font:600 15px/1.4 system-ui,sans-serif;padding:12px 18px;border-radius:14px;text-align:center}\n' : '') + String(look.style ?? '').replace(/</g, '')
    const w = (k) => (Object.hasOwn(mine.words, k) ? mine.words[k] : undefined)
    const order = mine.layout?.order ?? [], off = mine.layout?.hidden ?? []
    const res = new HTMLRewriter()
      .on('head', { element(el) { // last, so it wins over the page's own styles
        if (look.fonts_url?.startsWith('https://fonts.googleapis.com/css2?')) el.append(`<link rel="stylesheet" href="${esc(look.fonts_url)}">`, { html: true })
        if (css) el.append(`<style nonce="${nonce}">${css}</style>`, { html: true })
      } })
      .on('body', { element(el) {
        if (preview) el.append(`<div class="preview-note">${wanted ? 'Preview. Only you see this until you approve it in the app.' : 'This preview is no longer there. This is the page as it is now.'}</div>`, { html: true })
      } })
      .on('img[src], link[rel="preload"]', { element(el) {
        const at = el.tagName === 'img' ? 'src' : 'href', to = look.photos?.[el.getAttribute(at)]
        if (to && pic(to)) el.setAttribute(at, to)
      } })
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
