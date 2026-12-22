#!/usr/bin/env python3
"""Labels every text on index.html so Ellen can change it through the app's connector (Muse).
Run after editing index.html:  python3 tools/wording.py
Keeps the labels that exist, adds missing ones, marks each box with the texts in it (data-w: the
box goes when Ellen takes all of them away) and texts that must stay (keep), and writes wording.json (the list the connector reads)."""
import html, json, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
page = root / 'index.html'
src = page.read_text()
TOK = re.compile(r'<!--.*?-->|<[^>]+>|[^<]+', re.S)
VOID = {'img', 'br', 'source', 'input', 'meta', 'link', 'path', 'hr'}
INLINE = re.compile(r'</?(em|strong)>|<br\s*/?>')
name = lambda t: re.match(r'</?\s*([\w-]+)', t).group(1).lower()
attr = lambda t, a: (re.search(rf'\b{a}="([^"]*)"', t) or [None, None])[1]

def plain(s):  # what Ellen sees: *italic*, **bold**, new lines
    s = re.sub(r'<br\s*/?>', '\n', re.sub(r'</?strong>', '**', re.sub(r'</?em>', '*', s)))
    return html.unescape(s).replace('\u00a0', ' ').strip()

head, body = src.split('<body', 1)
body, script = body.rsplit('<script>', 1)
body = '<body' + body
toks = TOK.findall(body)
used = {}
for k in re.findall(r'data-t="([\w]+)-(\d+)"', src): used[k[0]] = max(used.get(k[0], 0), int(k[1]))
def new(sec):
    used[sec] = used.get(sec, 0) + 1
    return f'{sec}-{used[sec]}'

MEDIA = {'img', 'picture', 'input', 'form', 'video', 'iframe'}
out, stack, items, i = [], [], {}, 0
def add(key, sec, text, keep=False):
    for s in stack: s['keys'].append(key)
    if key in items and items[key]['text'] != text: raise SystemExit(f'label {key} is on two different texts')
    items[key] = {'key': key, 'section': sec, 'text': text, **({'keep': True} if keep or must(stack) else {})}
def must(st):  # form words the page can't work without, and the link to the legal page
    return any(s['n'] in ('label', 'button') or re.match(r'say-|hello$', s['id']) or s['href'].endswith('/terms') for s in st)
def close(s):
    if s['keys'] and not s['key'] and not s['media'] and not s['sec'] and s['n'] not in ('body', 'main') and len(set(s['keys'])) <= 14 \
       and not any(items[k].get('keep') for k in s['keys']):
        out[s['at']] = out[s['at']][:-1] + f' data-w="{" ".join(dict.fromkeys(s["keys"]))}">'

while i < len(toks):
    t = toks[i]
    sec = next((s['sec'] for s in reversed(stack) if s['sec']), 'page')
    skip = any(s['skip'] for s in stack)
    if t.startswith('<!--'): out.append(t); i += 1; continue
    inline = bool(INLINE.fullmatch(t))
    if t.startswith('<') and not (inline and not t.startswith('</') and stack and not skip):
        n = name(t)
        t = re.sub(r' data-w="[^"]*"', '', t)
        if n in MEDIA:
            for s in stack: s['media'] = True
        if t.startswith('</'): close(stack.pop())
        elif n not in VOID and not t.endswith('/>'):
            cls = (attr(t, 'class') or '').split()
            stack.append({'keys': [], 'media': n in MEDIA, 'id': attr(t, 'id') or '', 'href': attr(t, 'href') or '',
                          'at': len(out), 'n': n, 'sec': attr(t, 'data-s'), 'key': attr(t, 'data-t'),
                          'skip': n == 'svg' or bool({'tape', 'num', 'n', 'arrow', 'tick'} & set(cls))})
            if attr(t, 'data-tape'): add('tape', 'club', attr(t, 'data-tape'))
        out.append(t); i += 1; continue
    # a run of text with only em/strong/br inside
    j = i
    while j < len(toks) and (not toks[j].startswith('<') or INLINE.fullmatch(toks[j])): j += 1
    run = ''.join(toks[i:j])
    if skip or not re.search(r'[^\W_]', html.unescape(re.sub('<[^>]+>', '', run))): out.append(run); i = j; continue
    top = stack[-1]
    if top['key']: add(top['key'], sec, plain(run)); out.append(run)
    else:
        key = new(sec); add(key, sec, plain(run))
        if len(out) - 1 == top['at'] and toks[j].startswith('</'):
            out[top['at']] = out[top['at']][:-1] + f' data-t="{key}">'; out.append(run)
        else:
            a, b = re.match(r'\s*', run).group(), re.search(r'\s*$', run).group()
            out.append(f'{a}<x-t data-t="{key}">{run[len(a):len(run) - len(b)]}</x-t>{b}')
    i = j
body = ''.join(out)

if 'data-t="page-title"' not in head: head = head.replace('<title>', '<title data-t="page-title">')
if 'data-t="page-description"' not in head: head = head.replace('<meta name="description"', '<meta data-t="page-description" name="description"')
add('page-title', 'page', plain(re.search(r'<title[^>]*>(.*?)</title>', head, re.S)[1]), True)
add('page-description', 'page', html.unescape(re.search(r'name="description" content="([^"]*)"', head)[1]), True)
add('page-booking', 'page', html.unescape(re.search(r'name="booking-link" content="([^"]*)"', head)[1]), True)  # where every Book button goes
page.write_text(head + body + '<script>' + script)
secs = re.findall(r'<section[^>]*data-s="(\w+)"', body)
(root / 'wording.json').write_text(json.dumps({'place': 'website', 'sections': ['top'] + secs, 'items': list(items.values())}, ensure_ascii=False, indent=1) + '\n')
print(len(items), 'texts;', 'sections:', ['top'] + secs)
