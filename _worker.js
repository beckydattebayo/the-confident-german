// Puts Ellen's own words on the homepage. Muse saves them through the app's connector; this reads
// them and swaps them into the matching data-t texts, adds the sections, pages and forms Ellen made, and puts the
// page's parts in her order. An empty text is taken off the page, with its box (data-w) if nothing is left in it.
// If they can't be read: the last ones we had, and failing that the words written in index.html.
const SUPABASE = 'https://iecfolftpzyxgzovuwgz.supabase.co'
const KEY = 'sb_publishable_teb2MU7lzt6bAzjuVuepQQ_GOxD1-wz' // public browser key, the same one the app ships
const FRESH = 30_000
const SAVED = 'https://wording.internal/last-good'
const PART_OF = { '#app': 'app', '#mystery-club': 'club', '#prices': 'prices', '#about': 'about' } // links to a part that's hidden are hidden too
const KEEP = ['menu', 'footer'] // parts of the homepage that are on every page
let last = null, at = 0

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const words = (s) => esc(s).replace(/\*\*(.+?)\*\*/gs, '<strong>$1</strong>').replace(/\*(.+?)\*/gs, '<em>$1</em>').replace(/\r?\n/g, '<br>')
const plain = (s) => String(s).replace(/\*+/g, '').replace(/\s+/g, ' ')

const goes = (l) => (/^((https:\/\/|mailto:|#)\S+|\/([a-z0-9-]+(#[\w-]+)?)?)$/.test(l ?? '') ? l : null)

/** A text: paragraphs, "## " and "### " headings, "- " bullets, "1. " steps, [[form:name]], [words](address) links, ![what it shows](photo), and "---" lines that split it into cards. */
const pic = (u) => (/^(img\/[\w./-]+|https:\/\/[\w.-]+\/storage\/v1\/object\/public\/site-images\/[\w.-]+)$/.test(u) && !u.includes('..') ? u : null)
const line = (s) => words(s)
  .replace(/!\[([^\]]*)\]\(([^()\s<>]+)\)/g, (all, alt, u) => (pic(u) ? `<img src="${u}" alt="${alt.replace(/<[^>]*>/g, '')}" loading="lazy">` : all))
  .replace(/\[([^\]]+)\]\(([^()\s<>]+)\)/g, (all, t, u) => (goes(u) ? `<a href="${u}">${t}</a>` : all))
function rich(text, p = '<p class="sub">') {
  return String(text).split(/\r?\n\s*\r?\n/).filter((t) => t.trim()).map((t) => {
    let html = '', para = [], list = [], kind = 'ul'
    const flush = () => {
      if (para.length) { const h = line(para.join('\n').trim()); html += /^<img [^>]*>$/.test(h) ? h : `${p}${h}</p>` }
      if (list.length) html += `<${kind}>${list.map((l) => `<li>${line(l)}</li>`).join('')}</${kind}>`
      para = []; list = []
    }
    for (const l of t.trim().split(/\r?\n/)) {
      const form = l.match(ONLY_FORM), item = l.match(/^(-|\d+\.) (.*)/)
      if (form) { flush(); html += formHtml(form[1]) }
      else if (l.startsWith('### ')) { flush(); html += `<h3>${line(l.slice(4))}</h3>` }
      else if (l.startsWith('## ')) { flush(); html += `<h2 id="${anchor(l.slice(3))}">${line(l.slice(3))}</h2>` }
      else if (item) { const k = item[1] === '-' ? 'ul' : 'ol'; if (para.length || k !== kind) flush(); kind = k; list.push(item[2]) }
      else { if (list.length) flush(); para.push(l) }
    }
    flush()
    return html
  }).join('')
}
const cards = (parts) => `<div class="extra-cards">${parts.map((t) => `<div class="extra-card">${rich(t)}</div>`).join('')}</div>`
function body(text) {
  const parts = String(text).split(/^\s*---+\s*$/m).filter((p) => p.trim())
  return parts.length > 1 ? cards(parts) : rich(text)
}

const ONLY_FORM = /^\s*\[\[form:([a-z0-9-]+)\]\]\s*$/
const anchor = (h) => { const s = plain(h).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return ['terms', 'privacy', 'contact', 'delete'].find((k) => s.startsWith(k)) ?? (s || 'part') } // the first four are linked from the app

/** A form or quiz Ellen made. forms.js marks the quiz and sends the answers. */
function formHtml(name) {
  const f = last?.forms?.find((x) => x.name === name)
  if (!f) return ''
  const q = f.quiz?.questions ?? []
  const quiz = q.map((x, i) => `<fieldset data-correct="${Number(x.correct)}"><legend>${words(x.question)}</legend>${x.options.map((o, n) => `<label class="pick"><input type="radio" name="q${i}" value="${n + 1}"> <span>${words(o)}</span></label>`).join('')}${x.why ? `<p class="why" hidden>${words(x.why)}</p>` : ''}</fieldset>`).join('')
  const fields = f.fields.map((x, i) => {
    const at = `name="a${i}"${x.required ? ' required' : ''}`, label = `<span>${words(x.label)}</span>`
    if (x.type === 'tick') return `<label class="pick"><input type="checkbox" value="yes" ${at}> ${label}</label>`
    if (x.type === 'choice') return `<label>${label}<select ${at}><option value=""></option>${(x.options ?? []).map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>`
    if (x.type === 'long') return `<label>${label}<textarea rows="5" maxlength="4000" ${at}></textarea></label>`
    return `<label>${label}<input type="${x.type === 'email' ? 'email' : 'text'}" maxlength="${x.type === 'email' ? 254 : 300}"${x.type === 'email' ? ' autocomplete="email"' : ''} ${at}></label>`
  }).join('')
  const button = q.length && !f.fields.length && f.button === 'Send' ? 'Check my answers' : f.button
  return `<form class="site-form" data-form="${esc(f.id)}" data-results="${esc(JSON.stringify(f.quiz?.results ?? []))}" novalidate>${f.title ? `<h3>${words(f.title)}</h3>` : ''}${quiz}${fields}`
    + `<div class="site-trap" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div><p class="form-error" role="alert"></p><button class="btn btn-pop" type="submit">${words(button)}</button>`
    + `<div class="form-done" tabindex="-1" hidden><p class="score"></p>${f.fields.length ? `<p class="thanks">${words(f.thanks)}</p>` : ''}</div></form>`
}

/** The text of one of Ellen's own pages. Under each "## " heading, texts between --- lines become cards; forms stay full width. */
function pageText(text) {
  const html = String(text).split(/^(?=## )/m).map((group) => {
    let [first, ...rest] = group.split(/^\s*---+\s*$/m)
    const head = rest.length && first.match(/^\s*(## .*\n)?\s*(?=### )/) // starts with a small heading: a card too
    if (head) { rest.unshift(first.slice(head[0].length)); first = head[0] }
    let out = rich(first), row = []
    const flush = () => { if (row.length) out += cards(row); row = [] }
    for (const t of rest.filter((t) => t.trim())) { if (t.trim().split(/\s*\n\s*/).every((l) => ONLY_FORM.test(l))) { flush(); out += rich(t) } else row.push(t) }
    flush()
    return out
  }).join('')
  return html.replace(/href="#([\w-]+)"/g, (all, id) => (html.includes(`id="${id}"`) ? all : `href="/#${id}"`)) // not on this page: on the homepage
}
const menuLink = (p, cls = '') => `<a${cls} href="/${p.slug}">${esc(p.menu_label || p.title)}</a>`
const idOf = (s) => `s-${String(s.id).slice(0, 8)}`

function extra(s) {
  const button = s.button ? `<p class="extra-btn"><a class="btn btn-pop${goes(s.link) ? '' : ' book'}" href="${esc(goes(s.link) ?? '#')}">${words(s.button)}</a></p>` : ''
  return `<section class="pad extra" id="${idOf(s)}"><div class="wrap center reveal"><h2>${words(s.heading)}</h2>${body(s.body)}${button}</div></section>`
}

/** Ellen's version of the terms and privacy page, in the shell of terms.html. */
function terms(page, own) {
  const [intro, ...parts] = own.body.split(/^(?=## )/m), names = parts.map((t) => t.match(/^## (.*)/)[1])
  return new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(`${plain(own.title)} · German with Ellen`) } })
    .on('meta[name="description"]', { element(el) { if (own.description) el.setAttribute('content', plain(own.description)) } })
    .on('header h1', { element(el) { el.setInnerContent(words(own.title), { html: true }) } })
    .on('header p', { element(el) { el.replace(rich(intro, '<p>'), { html: true }) } })
    .on('nav.jump', { element(el) { el.setInnerContent(names.map((n) => `<a href="#${anchor(n)}">${words(n)}</a>`).join(''), { html: true }) } })
    .on('main', { element(el) { el.setInnerContent(parts.map((t) => `<section>${rich(t, '<p>')}</section>`).join(''), { html: true }) } })
    .transform(page)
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
    const own = (path) => get(path).catch((e) => { if (e.message === 'wording 404') return []; throw e }) // tables not there yet
    const [w, sections, layout, design, pages, forms] = await Promise.all([
      get('wording?place=eq.website&select=key,value'),
      get('website_sections?place=eq.website&visible=eq.true&select=id,after,heading,body,button,link&order=position,created_at'),
      get('page_layout?place=eq.website&select=order,hidden'),
      get('page_design?place=eq.website&select=design'),
      own('site_pages?place=eq.website&select=slug,title,description,body,menu,menu_label&order=created_at'),
      own('site_forms?select=id,name,title,fields,quiz,button,thanks'),
    ])
    last = { words: Object.fromEntries(w.map((r) => [r.key, r.value])), sections, layout: layout[0], design: design[0]?.design, pages, forms }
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
    const url = new URL(request.url), path = url.pathname.slice(1), reading = read(env, ctx)
    const own = path ? (await reading).pages?.find((p) => p.slug === path) : undefined, legal = path === 'terms'
    const id = url.searchParams.get('preview'), preview = /^[0-9a-f-]{36}$/i.test(id ?? '')
    const [page, mine, wanted] = await Promise.all([env.ASSETS.fetch(own && !legal ? new Request(new URL('/', url), { method: request.method, headers }) : new Request(request, { headers })), reading, preview ? draft(env, id) : null])
    if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html')) return page
    if (path && !own && !legal) return Response.redirect(new URL('/', url), 302) // no such page (any more)
    const out = new Response(page.body, page)
    out.headers.delete('ETag'); out.headers.delete('Last-Modified')
    const look = (wanted ?? mine).design ?? {}, nonce = crypto.randomUUID()
    if (preview) { out.headers.set('Cache-Control', 'no-store'); out.headers.set('X-Robots-Tag', 'noindex') }
    const csp = out.headers.get('Content-Security-Policy')
    if (csp) out.headers.set('Content-Security-Policy', csp.replace("style-src 'self'", `style-src 'self' 'nonce-${nonce}'`).replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`).replace("img-src 'self'", `img-src 'self' ${env.SUPABASE_URL || SUPABASE}`))
    const js = legal ? '' : String(look.js ?? '').replace(/<(?=\/script|!--)/gi, '<\\') // never ends the tag early
    const css = (preview ? '.preview-note{position:fixed;z-index:999;left:50%;bottom:16px;transform:translateX(-50%);width:max-content;max-width:92vw;background:#1a1a1a;color:#fff;font:600 15px/1.4 system-ui,sans-serif;padding:12px 18px;border-radius:14px;text-align:center}\n' : '') + (legal ? (String(look.style ?? '').match(/:root\s*\{[^{}]*\}/g) ?? []).join('\n') : String(look.style ?? '')).replace(/</g, '') // the terms page takes only her colours and fonts
    const about = own && { 'page-title': `${own.title} · German with Ellen`, 'page-description': own.description || own.title, 'share-title': own.title, 'share-description': own.description || own.title }
    const w = (k) => about?.[k] ?? (Object.hasOwn(mine.words, k) ? mine.words[k] : undefined)
    const order = mine.layout?.order ?? [], off = mine.layout?.hidden ?? [], pages = mine.pages ?? []
    const added = Object.fromEntries((path ? [] : mine.sections).map((s) => [s.after, '']))
    for (const s of path ? [] : mine.sections) added[s.after] += extra(s)
    const text = own && !legal ? pageText(own.body) : '', forms = (text + Object.values(added).join('')).includes(' data-form="')
    const res = new HTMLRewriter()
      .on('head', { element(el) { // last, so it wins over the page's own styles
        if (forms) el.append('<link rel="stylesheet" href="/forms.css"><script src="/forms.js" defer></script>', { html: true })
        if (look.fonts_url?.startsWith('https://fonts.googleapis.com/css2?')) el.append(`<link rel="stylesheet" href="${esc(look.fonts_url)}">`, { html: true })
        if (css) el.append(`<style nonce="${nonce}">${css}</style>`, { html: true })
      } })
      .on('body', { element(el) {
        if (js) el.append(`<script nonce="${nonce}">(() => {\n${js}\n})()</script>`, { html: true })
        if (preview) el.append(`<div class="preview-note">${wanted ? 'Preview. Only you see this until you approve it in the app.' : 'This preview is no longer there. This is the page as it is now.'}</div>`, { html: true })
      } })
      .on('img, source[srcset], link[rel="preload"]', { element(el) {
        const at = { img: 'src', source: 'srcset' }[el.tagName] ?? 'href', to = look.photos?.[el.getAttribute('data-photo') ?? el.getAttribute(at)]
        if (to && pic(to)) { el.setAttribute(at, to); el.setAttribute('data-own', '') }
      } })
      .on('[data-w]', { element(el) {
        if (el.getAttribute('data-w').split(' ').every((k) => w(k) === '')) el.setAttribute('hidden', '')
      } })
      .on('a[href^="#"]', { element(el) {
        const to = el.getAttribute('href')
        if (own && !legal) el.setAttribute('href', to === '#top' ? '/' : '/' + to)
        if (!off.includes(PART_OF[to])) return
        if (el.hasAttribute('data-inline')) { el.removeAttribute('href'); el.removeAttribute('style') } // mid-sentence: keep the words
        else el.setAttribute('hidden', '')
      } })
      .on('[data-t]', { element(el) {
        const v = w(el.getAttribute('data-t'))
        if (v === undefined || (el.getAttribute('data-t') === 'page-booking' && !goes(v))) return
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
        const name = el.getAttribute('data-s'), sections = added[name] ?? ''
        if (own && !KEEP.includes(name)) return void el.remove()
        if (off.includes(name)) el.setAttribute('hidden', '')
        if (path || !order.includes(name)) { if (sections) el.after(sections, { html: true }); return }
        el.before(`<!--[${name}-->`, { html: true })
        el.after(`${sections}<!--]${name}-->`, { html: true })
      } })
      .on('.navlinks a.book', { element(el) { el.before(pages.filter((p) => p.menu === 'top').map((p) => menuLink(p, ' class="l"')).join(''), { html: true }) } })
      .on('footer .pages', { element(el) {
        const links = pages.filter((p) => p.menu !== 'none').map((p) => menuLink(p)).join(' ')
        if (links) { el.removeAttribute('hidden'); el.setInnerContent(links, { html: true }) }
      } })
      .on('nav#nav', { element(el) { if (own && !legal) el.after(`<main class="page extra wrap"><h1>${words(own.title)}</h1>${text}</main>`, { html: true }) } })
      .on('link[rel="canonical"], meta[property="og:url"]', { element(el) { if (own) el.setAttribute(el.tagName === 'link' ? 'href' : 'content', `https://germanwithellen.com/${own.slug}`) } })
      .transform(legal && own ? terms(out, own) : out)
    return order.length && !path ? new Response(arrange(await res.text(), order), res) : res
  },
}
