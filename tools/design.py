#!/usr/bin/env python3
"""Writes design.json: the colours, fonts, photos, styles and parts of this page that Ellen can change
through the app's connector (Muse). Run after editing index.html:  python3 tools/design.py"""
import json, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'index.html').read_text()
css = re.search(r'<style>(.*?)</style>', src, re.S)[1].strip()

def value(var): return re.search(rf'{var}:\s*([^;}}]+)', css)[1].strip()
def look(rows): return [{'name': n, 'var': v, 'value': value(v), 'what': w} for n, v, w in rows]
def parts(html):
    out = {}
    for m in re.finditer(r'<(\w+)\b[^>]*\bdata-s="([a-z]+)"', html):
        depth = 0
        for t in re.finditer(rf'<(/?){m[1]}\b[^>]*>', html[m.start():]):
            depth += -1 if t[1] else 1
            if not depth: out[m[2]] = html[m.start():m.start() + t.end()]; break
    return out

COLORS = [
    ('apricot', '--apricot', 'main orange: buttons, the last section, highlights'), ('apricot-deep', '--apricot-deep', 'darker orange: small headings, button edges'),
    ('apricot-soft', '--apricot-soft', 'very light orange'), ('background', '--cream', 'page background and menu bar'), ('text', '--ink', 'text, and the dark price card'),
    ('cards', '--card', 'white cards and white sections'), ('green', '--forest', 'green: the app section, green buttons, words in italics at the top'),
    ('green-deep', '--forest-deep', 'edges of green buttons'), ('green-soft', '--forest-soft', 'background of the language labels'),
    ('club-dark', '--noir-deep', 'background of the Mystery Club section'), ('club-night', '--noir', 'Club price card, text on the case files'),
    ('club-manila', '--manila', 'Club text and case files'), ('club-manila-deep', '--manila-deep', 'edge of the Club price label'),
    ('club-folder', '--folder', 'lighter top of the case files'), ('club-card', '--club-card', 'light card with the free case in the Mystery Club section'),
    ('club-red', '--red', 'red string, pins and stamp'), ('club-yellow', '--tape', 'yellow tape and Club button'),
]
FONTS = [('heading', '--f-heading', 'headings'), ('body', '--f-body', 'normal text and buttons'), ('typewriter', '--f-type', 'typewriter text in the Mystery Club section')]
PHOTOS = [
    ('ellen.jpg', 'the round-cornered picture of Ellen at the top left'), ('img/ellen-portrait.jpg', 'the portrait of Ellen in About (upright, 4:5)'),
    ('img/club/desk.jpg', 'the wide detective picture above the Mystery Club section'),
    ('img/home.jpg', "app screen: home (upright phone picture; it shows in more than one place)"), ('img/materials.jpg', 'app screen: materials (upright phone picture; more than one place)'),
    ('img/lessons.jpg', 'app screen: lessons (upright phone picture)'), ('img/page.jpg', 'app screen: a page (upright phone picture)'),
    ('img/club/harriet.webp', 'Lex, the round moving picture in the Mystery Club section (square; moving WebP or GIF, or a still photo)'),
]
NOTES = ("The words in the parts are the built-in ones; Ellen may have changed them. Each part is [data-s=\"name\"] in the page, sections Ellen added are #s-… (css_id in list_website_sections). "
         "Computer first; phone rules are at max-width 960px and 640px. The phone menu has only the buttons. .reveal parts fade in while scrolling.")

def built(names, html):
    for p, _ in names: assert p in html, f'{p} is not on the page'
    return [{'name': p, 'what': w} for p, w in names]
if __name__ == '__main__':
    fonts = [{**f, 'fallback': f['value'].split(',', 1)[1], 'value': f['value'].split('"')[1]} for f in look(FONTS)]
    data = {'place': 'website', 'colors': look(COLORS), 'fonts': fonts, 'photos': built(PHOTOS, src), 'css': css, 'parts': parts(src), 'notes': NOTES}
    (root / 'design.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(len(data['colors']), 'colours,', len(data['photos']), 'photos,', ', '.join(data['parts']))
