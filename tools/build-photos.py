#!/usr/bin/env python3
"""Collects official portraits for the people in extension/data/leaders/*.js.

For each person without a portrait it reads the government page the person's record cites, finds the image
that page ties to their name, checks that the image shows one face, crops to the face and shrinks it to
80 px (WebP). It never searches elsewhere: a portrait comes from the cited page or not at all.

An image is tied to a name in one of four ways, strongest first:
  alt    the image's alt, title or label text holds the first and last name, and little else
  file   the image's file name holds the first and last name
  card   the smallest block around the image that has any text is short, names this person and no other,
         and holds no other image
  last   the alt text or file name holds the last name and nothing else that could be a name ("Smith.jpg",
         "Mayor Smith headshot"), and nobody else on the page shares that last name

A record's other source pages are read too, on government addresses only, and there only alt and file count.

Then the image must decode, show exactly one face of a fair size, and not be shared by two different names
(a shared image is a placeholder). An image whose file name says "LG" is not taken for anyone but a
lieutenant governor, whatever its alt text says.

Writes:
  extension/data/photos/<xx>.js   the portraits, added to those already there
  research/photos/<xx>.json       where each new portrait came from: page, image address, how it matched

Then run tools/build-leaders.mjs, which gives each person the id of their portrait.

  python3 tools/build-photos.py                 every state
  python3 tools/build-photos.py --state va tx   some states
  python3 tools/build-photos.py --sheets        also write contact sheets to .cache/sheets/ for review
  python3 tools/build-photos.py --repack        re-encode what is on file and drop unused portraits

Needs Python 3 with Pillow, beautifulsoup4, lxml and opencv-python-headless, and the YuNet face model at
.cache/models/yunet.onnx (opencv_zoo: face_detection_yunet_2023mar.onnx). Pages and images are cached in
.cache/, so a second run is quick.
"""
import argparse
import base64
import concurrent.futures
import datetime
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import threading
import unicodedata
import urllib.parse
import warnings
from collections import Counter, defaultdict

import cv2
import numpy as np
from bs4 import BeautifulSoup, XMLParsedAsHTMLWarning
from PIL import Image, ImageDraw, ImageOps

warnings.filterwarnings('ignore', category=XMLParsedAsHTMLWarning)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
CACHE = os.path.join(ROOT, '.cache')
MODEL = os.path.join(CACHE, 'models', 'yunet.onnx')
AGENT = 'Mozilla/5.0 (X11; Linux x86_64) officials-research-check'
# Portraits show at 40 px, so 80 px covers a high-density screen. WebP at this size is about 40% of the
# bytes of the 96 px JPEG used before, and portraits are most of the package.
SIZE = 80
MIME = 'image/webp'


def encode(im):
    """A square PIL image as portrait bytes."""
    buf = io.BytesIO()
    im.convert('RGB').resize((SIZE, SIZE), Image.LANCZOS).save(buf, 'WEBP', quality=70, method=6)
    return buf.getvalue()

SUFFIX = {'jr', 'sr', 'ii', 'iii', 'iv', 'v', 'phd', 'md', 'esq', 'pe', 'aicp', 'cpa', 'jd', 'dds', 'dvm', 'mba', 'mpa', 'rn', 'cfm', 'pla'}
PREFIX = {'dr', 'hon', 'mr', 'mrs', 'ms', 'rev', 'judge', 'mayor', 'commissioner', 'councilmember', 'councilman', 'councilwoman', 'supervisor', 'senator', 'governor'}
# Last names that are also ordinary words in file names and alt text. They never match on the last name alone.
COMMON = set('''hall park parks green greene brown white black young king price banks court wells rivers woods wood fields
brooks stone hill hills lake ford bell cook mayor judge board staff house power powers water waters north south west east
english french long short little rich strong sharp bright day knight page lane street church mills miller baker carter
cooper fisher hunter mason porter potter smith taylor turner walker ward weaver wright school center office member
clerk chair district county city town village council commission planning photo image portrait head shot profile'''.split())
# Words in a label that say nothing against an image being the person's portrait.
PLAIN = set('''the of and for photo image picture portrait headshot head shot official commissioner mayor council
councilmember councilman councilwoman member supervisor chair chairman chairwoman vice president judge county city
district ward precinct place seat at large pro tem alderman alderwoman trustee governor lieutenant director web
copy crop cropped resized small sm final new jpg jpeg png scaled min edit edited color square comm cmsr hon
bio web website thumb thumbnail large medium full size dr mr mrs ms lt gov rep sen wide updated profile
staff board team'''.split())
SKIP_IMG = re.compile(r'(logo|seal|icon|sprite|banner|spacer|blank|placeholder|no[-_ ]?photo|no[-_ ]?image|default[-_ ]?(user|avatar|profile)|avatar[-_ ]?default|silhouette|facebook|twitter|instagram|youtube|linkedin|nextdoor|badge|flag|map|arrow|button|bg[-_.]|background|header|footer|loading|pixel)', re.I)
BOT = re.compile(r'(just a moment\.\.\.|cf-challenge|attention required|access denied|request unsuccessful|captcha|are you a robot|pardon our interruption)', re.I)


def fold(s):
    s = unicodedata.normalize('NFD', str(s or ''))
    s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r"['’‘`.]", '', s)
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def name_keys(name):
    """(set of first names, last name), or None when the name cannot be matched safely."""
    nick = re.findall(r'["“(]([^"”)]+)["”)]', name)
    base = re.sub(r'["“(][^"”)]+["”)]', ' ', name).split(',')[0]
    toks = [t for t in fold(base).split() if t not in SUFFIX]
    while toks and toks[0] in PREFIX:
        toks = toks[1:]
    if len(toks) < 2:
        return None
    firsts = {toks[0]} | {fold(n).split()[0] for n in nick if fold(n)}
    if len(toks[0]) == 1 and len(toks) > 2:
        firsts.add(toks[1])
    firsts = {f for f in firsts if len(f) > 1}
    last = toks[-1]
    if not firsts or len(last) < 2:
        return None
    return firsts, last


def only_last(text, keys, own):
    """True when text holds the last name and no other word that could be a name."""
    if keys[1] not in text.split():
        return False
    for w in text.split():
        if w in own or w in PLAIN or w in SUFFIX or len(w) <= 2 or any(c.isdigit() for c in w):
            continue
        if any(len(f) >= 3 and (w.startswith(f[:3]) and (w.startswith(f) or f.startswith(w))) for f in keys[0]):
            continue  # "Ken" for Kenneth, "Samuel" for Sam
        return False
    return True


TITLE_THEN = re.compile(r'\b(?:commissioner|councilmember|councilman|councilwoman|supervisor|mayor|judge|alderman|trustee|chair|chairman) ([a-z]{3,})')


def names_someone_else(label, own):
    """True when alt text reads "Commissioner Daugherty" and Daugherty is not this person."""
    return any(w not in own and w not in PLAIN for w in TITLE_THEN.findall(label))


GOV_HOST = re.compile(r'(\.gov|\.mil|\.us)$')
LG_FILE = re.compile(r'(^|[^a-z])(lg|ltgov|ltg|lieutenant)([^a-z]|$)')


def names_full(text_words, text_squashed, keys):
    firsts, last = keys
    if last in text_words and firsts & text_words:
        return True
    # "johnsmith.jpg", "smith_john" once the separators are gone
    return any(len(f) + len(last) >= 8 and (f + last in text_squashed or last + f in text_squashed) for f in firsts)


# ---------- reading pages and images ----------

def cache_path(kind, url):
    return os.path.join(CACHE, kind, hashlib.sha1(url.encode()).hexdigest())


def fetch(url, kind, limit=12_000_000, timeout=40):
    """Bytes of the address, or None. Results, failures included, are kept in .cache/."""
    path = cache_path(kind, url)
    if os.path.exists(path):
        with open(path, 'rb') as f:
            return f.read()
    if os.path.exists(path + '.err'):
        return None
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f'{path}.{threading.get_ident()}.tmp'
    try:
        r = subprocess.run(['curl', '-sSL', '--compressed', '--fail', '-m', str(timeout), '--max-filesize', str(limit),
                            '-A', AGENT, '-o', tmp, url], capture_output=True, timeout=timeout + 15)
        if r.returncode == 0 and os.path.exists(tmp):
            os.replace(tmp, path)
            with open(path, 'rb') as f:
                return f.read()
        why = (r.stderr or b'').decode('utf8', 'replace').strip()[:200]
    except Exception as e:  # noqa: BLE001
        why = str(e)[:200]
    if os.path.exists(tmp):
        os.remove(tmp)
    with open(path + '.err', 'w') as f:
        f.write(why)
    return None


def clean_url(base, src):
    src = (src or '').strip()
    if not src or src.startswith(('data:', 'javascript:', '#', 'blob:')):
        return ''
    u = urllib.parse.urljoin(base, src)
    if not u.startswith(('http://', 'https://')):
        return ''
    return u.replace(' ', '%20')


def largest_from_srcset(srcset):
    best, score = '', -1.0
    for part in (srcset or '').split(','):
        bits = part.strip().split()
        if not bits:
            continue
        s = 1.0
        if len(bits) > 1:
            m = re.match(r'([\d.]+)[wx]', bits[1])
            s = float(m.group(1)) if m else 1.0
        if s > score:
            best, score = bits[0], s
    return best


def page_images(soup, base):
    """Every candidate image on the page: (element, [addresses to try], label text, file name text)."""
    out = []
    for el in soup.find_all(True):
        urls = []
        if el.name == 'img':
            for attr in ('data-src', 'data-lazy-src', 'data-original', 'data-lazy', 'data-image'):
                urls.append(el.get(attr))
            urls.append(largest_from_srcset(el.get('data-srcset') or el.get('srcset')))
            urls.append(el.get('src'))
            try:
                w, h = int(el.get('width') or 999), int(el.get('height') or 999)
                if w < 40 or h < 40:
                    continue
            except ValueError:
                pass
        else:
            style = el.get('style') or ''
            if 'url(' not in style:
                for attr in ('data-bg', 'data-background-image', 'data-bg-src'):
                    if el.get(attr):
                        urls.append(el.get(attr))
            for m in re.finditer(r'url\(\s*[\'"]?([^\'")]+)[\'"]?\s*\)', style):
                urls.append(m.group(1))
        urls = [clean_url(base, u) for u in urls if u]
        urls = [u for u in dict.fromkeys(urls) if u and not re.search(r'\.svg(\?|$)', u, re.I)]
        if not urls:
            continue
        stem = urllib.parse.unquote(urllib.parse.urlparse(urls[0]).path.rsplit('/', 1)[-1])
        if SKIP_IMG.search(stem):
            continue
        labels = [el.get('alt'), el.get('title'), el.get('aria-label')]
        par = el.parent
        if par is not None and par.name == 'a':
            labels += [par.get('title'), par.get('aria-label')]
        if par is not None and par.name in ('figure', 'picture') or (par is not None and par.parent is not None and par.parent.name == 'figure'):
            fig = par if par.name == 'figure' else par.parent
            cap = fig.find('figcaption') if fig is not None else None
            if cap is not None:
                labels.append(cap.get_text(' '))
        out.append((el, urls, fold(' '.join(x for x in labels if x)), fold(re.sub(r'\.[A-Za-z0-9]{2,5}$', '', stem))))
    return out


def card_text(el, ancestors):
    """Text of the smallest block around the image that has words, if that block holds no other image.
    ancestors: for every image on the page, the ids of the elements it sits inside."""
    node = el.parent
    for _ in range(7):
        if node is None or node.name in ('body', 'html', '[document]'):
            return ''
        text = fold(node.get_text(' '))
        if len(text.replace(' ', '')) >= 5:
            if len(text) > 400:
                return ''
            return text if sum(1 for a in ancestors if id(node) in a) == 1 else ''
        node = node.parent
    return ''


# ---------- checking and shrinking an image ----------

_detector = None
_detect_lock = threading.Lock()


def detect(bgr):
    global _detector
    with _detect_lock:
        if _detector is None:
            _detector = cv2.FaceDetectorYN.create(MODEL, '', (320, 320), 0.6, 0.3, 5000)
        h, w = bgr.shape[:2]
        _detector.setInputSize((w, h))
        _, faces = _detector.detect(bgr)
    return [] if faces is None else [(float(f[0]), float(f[1]), float(f[2]), float(f[3]), float(f[14])) for f in faces]


def portrait(data):
    """(jpeg bytes, None) for an image that shows one face, else (None, reason)."""
    try:
        im = Image.open(io.BytesIO(data))
        im.seek(0)
        im = ImageOps.exif_transpose(im)
        if im.mode in ('RGBA', 'LA', 'P'):
            rgba = im.convert('RGBA')
            bg = Image.new('RGB', rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.split()[3])
            im = bg
        else:
            im = im.convert('RGB')
    except Exception:  # noqa: BLE001
        return None, 'not an image'
    W, H = im.size
    if min(W, H) < 60:
        return None, 'too small'
    if not 0.4 <= W / H <= 2.2:
        return None, 'wrong shape'
    scale = min(1.0, 640 / max(W, H))
    small = im.resize((max(1, round(W * scale)), max(1, round(H * scale))), Image.BILINEAR) if scale < 1 else im
    bgr = cv2.cvtColor(np.asarray(small), cv2.COLOR_RGB2BGR)
    faces = sorted(detect(bgr), key=lambda f: -f[2] * f[3])
    strong = [f for f in faces if f[4] >= 0.75]
    if not strong:
        return None, 'no face'
    x, y, w, h, _ = strong[0]
    if any(f is not strong[0] and f[3] >= 0.45 * h for f in faces):
        return None, 'more than one face'
    x, y, w, h = x / scale, y / scale, w / scale, h / scale
    if h < 0.12 * H or w < 0.08 * W:
        return None, 'face too small in the picture'
    side = min(W, H, max(w, h) * 2.5)
    if side < 44:
        return None, 'face too small'
    cx, cy = x + w / 2, y + h / 2 + 0.12 * h
    left = min(max(cx - side / 2, 0), W - side)
    top = min(max(cy - side / 2, 0), H - side)
    return encode(im.crop((round(left), round(top), round(left + side), round(top + side)))), None


def ahash(jpeg):
    g = Image.open(io.BytesIO(jpeg)).convert('L').resize((8, 8), Image.BILINEAR)
    px = list(g.tobytes())
    avg = sum(px) / 64
    return ''.join('1' if p > avg else '0' for p in px)


# ---------- one host ----------

def work_host(pages, wanted_by_page, roster_by_page, found, stats):
    for page in pages:
        wanted = [p for p in wanted_by_page[page] if p['id'] not in found]
        if not wanted:
            continue
        if re.search(r'\.pdf(\?|$)', page, re.I):
            stats['pdf page'] += 1
            continue
        raw = fetch(page, 'pages', limit=6_000_000)
        if raw is None:
            stats['page unread'] += 1
            continue
        if raw[:5] == b'%PDF-':
            stats['pdf page'] += 1
            continue
        html = raw.decode('utf8', 'replace')
        if len(html) < 30000 and BOT.search(html):
            stats['page behind a bot check'] += 1
            continue
        try:
            soup = BeautifulSoup(html, 'lxml')
        except Exception:  # noqa: BLE001
            stats['page unread'] += 1
            continue
        base_tag = soup.find('base', href=True)
        base = urllib.parse.urljoin(page, base_tag['href']) if base_tag else page
        images = page_images(soup, base)
        if not images:
            stats['page with no images'] += 1
            continue
        els = [i[0] for i in images]
        roster = {}
        for p in roster_by_page[page]:
            k = name_keys(p['name'])
            if k:
                roster[fold(p['name'])] = k
        last_count = Counter(k[1] for k in roster.values())
        ancestors = [{id(a) for a in el.parents} for el in els]
        cards = [card_text(el, ancestors) for el in els]
        # claims[image index] = {folded name: strength}; an image claimed by two names is dropped
        claims = defaultdict(dict)
        for i, (el, urls, label, stem) in enumerate(images):
            lw, sw, cw = set(label.split()), set(stem.split()), set(cards[i].split())
            lsq, ssq = label.replace(' ', ''), stem.replace(' ', '')
            for nm, k in roster.items():
                if label and names_full(lw, lsq, k):
                    claims[i][nm] = 4
                elif names_full(sw, ssq, k):
                    claims[i][nm] = 3
                elif cards[i] and k[1] in cw and k[0] & cw:
                    claims[i][nm] = 2
                elif len(k[1]) >= 5 and k[1] not in COMMON and last_count[k[1]] == 1 and not names_someone_else(label, set(nm.split())) and (only_last(label, k, set(nm.split())) or only_last(stem, k, set(nm.split()))):
                    claims[i][nm] = 1
        method = {4: 'alt', 3: 'file', 2: 'card', 1: 'last'}
        for p in wanted:
            nm = fold(p['name'])
            if nm not in roster:
                continue
            own = set(nm.split())
            options = []
            for i, who in claims.items():
                if nm not in who:
                    continue
                top = max(who.values())
                if who[nm] < top or sum(1 for v in who.values() if v == top) > 1:
                    continue  # someone else has an equal or better claim on this image
                # Of several images with the same claim, take the one whose label says least beyond the name:
                # "Jane Doe" before "Jane Doe graduation".
                text = images[i][2] if who[nm] == 4 else images[i][3] if who[nm] == 3 else ''
                extra = sum(1 for w in text.split() if w not in own and w not in PLAIN and not w.isdigit())
                if who[nm] == 4 and extra > 4:
                    continue  # a caption, not a label: "Jane Doe presents the award to ..."
                if who[nm] < 3 and page in p.get('more', []):
                    continue  # on a record's other pages only a full-name match counts
                if LG_FILE.search(images[i][3]) and 'lieutenant' not in fold(p.get('title', '')):
                    continue
                options.append((-who[nm], extra, i))
            for neg, _, i in sorted(options):
                done = False
                for u in images[i][1][:3]:
                    data = fetch(u, 'img')
                    if data is None:
                        continue
                    jpeg, why = portrait(data)
                    if jpeg is None:
                        stats[f'image refused: {why}'] += 1
                        continue
                    found[p['id']] = {'name': p['name'], 'state': p['state'], 'page': page, 'image': u, 'match': method[-neg],
                                      'sha': hashlib.sha256(data).hexdigest(), 'jpeg': jpeg}
                    done = True
                    break
                if done:
                    break


# ---------- files ----------

PHOTO_LINE = re.compile(r'^"([^"]+)":"(data:image/[^"]+)",?$', re.M)


def read_photos(state):
    path = os.path.join(ROOT, 'extension', 'data', 'photos', f'{state}.js')
    if not os.path.exists(path):
        return {}
    with open(path, encoding='utf8') as f:
        return dict(PHOTO_LINE.findall(f.read()))


def write_photos(state, photos):
    path = os.path.join(ROOT, 'extension', 'data', 'photos', f'{state}.js')
    lines = ['// Official portraits from government websites in one state, 80 px WebP. Built by tools/build-photos.py;',
             '// where each one came from is in research/photos/. Do not edit by hand.',
             'export const PHOTOS = {']
    lines += [f'"{k}":"{v}",' for k, v in sorted(photos.items())]
    lines += ['};', '']
    with open(path, 'w', encoding='utf8') as f:
        f.write('\n'.join(lines))


def sheet(state, entries):
    cols, cell, label = 10, SIZE, 26
    rows = (len(entries) + cols - 1) // cols
    im = Image.new('RGB', (cols * (cell + 8), rows * (cell + label)), (255, 255, 255))
    d = ImageDraw.Draw(im)
    for n, (pid, jpeg, name, match) in enumerate(entries):
        x, y = (n % cols) * (cell + 8), (n // cols) * (cell + label)
        im.paste(Image.open(io.BytesIO(jpeg)), (x, y))
        d.text((x, y + cell + 1), name[:17], fill=(0, 0, 0))
        d.text((x, y + cell + 12), match, fill=(120, 120, 120))
    os.makedirs(os.path.join(CACHE, 'sheets'), exist_ok=True)
    im.save(os.path.join(CACHE, 'sheets', f'{state}.jpg'), quality=85)


def repack():
    """Re-encode every portrait on file and drop the ones no person carries. No page is read."""
    people = json.loads(subprocess.run(['node', os.path.join(ROOT, 'tools', 'dump-people.mjs')], capture_output=True, check=True).stdout)
    used = defaultdict(set)
    for p in people:
        if p['photo']:
            used[p['state']].add(p['photo'])
    before = after = kept = dropped = 0
    folder = os.path.join(ROOT, 'extension', 'data', 'photos')
    for name in sorted(os.listdir(folder)):
        st = name[:2]
        photos = read_photos(st)
        out = {}
        for pid, url in photos.items():
            before += len(url)
            if pid not in used[st]:
                dropped += 1
                continue
            if not url.startswith(f'data:{MIME};'):
                im = Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1])))
                url = f'data:{MIME};base64,' + base64.b64encode(encode(im)).decode()
            out[pid] = url
            after += len(url)
            kept += 1
        if out:
            write_photos(st, out)
        else:
            os.remove(os.path.join(folder, name))
    print(f'{kept} portraits kept, {dropped} dropped as unused; {before / 1e6:.1f} MB -> {after / 1e6:.1f} MB')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--state', nargs='*', default=[], help='two-letter codes; default all')
    ap.add_argument('--workers', type=int, default=24)
    ap.add_argument('--sheets', action='store_true', help='write contact sheets to .cache/sheets/')
    ap.add_argument('--repack', action='store_true', help='re-encode the portraits on file at the current size and format, and drop those no record uses; reads no website')
    args = ap.parse_args()
    if args.repack:
        return repack()
    if not os.path.exists(MODEL):
        sys.exit(f'missing face model: {MODEL}')
    states = {s.lower() for s in args.state}
    people = json.loads(subprocess.run(['node', os.path.join(ROOT, 'tools', 'dump-people.mjs')], capture_output=True, check=True).stdout)
    if states:
        people = [p for p in people if p['state'] in states]
    on_file = {st: read_photos(st) for st in {p['state'] for p in people}}
    wanted_by_page, roster_by_page = defaultdict(list), defaultdict(list)
    need = 0
    for p in people:
        has = p['id'] in on_file[p['state']] or (p['photo'] and p['photo'] in on_file[p['state']])
        need += 0 if has else 1
        more = [u for u in p.get('more', []) if GOV_HOST.search(urllib.parse.urlparse(u).netloc.lower())]
        p['more'] = more
        for u in p['pages'] + more:
            roster_by_page[u].append(p)
            if not has:
                wanted_by_page[u].append(p)
    by_host = defaultdict(list)
    for u in wanted_by_page:
        by_host[urllib.parse.urlparse(u).netloc].append(u)
    print(f'{len(people)} people, {need} without a portrait, {len(wanted_by_page)} pages on {len(by_host)} sites', flush=True)

    found, stats = {}, Counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(work_host, pages, wanted_by_page, roster_by_page, found, stats) for pages in by_host.values()]
        for n, fut in enumerate(concurrent.futures.as_completed(futures), 1):
            try:
                fut.result()
            except Exception as e:  # noqa: BLE001
                stats[f'error: {type(e).__name__}'] += 1
            if n % 100 == 0:
                print(f'  {n}/{len(futures)} sites, {len(found)} portraits', flush=True)

    # An image two different people share is a placeholder, however it matched.
    slug_name = lambda rec: fold(rec['name'])  # noqa: E731
    by_sha, by_hash = defaultdict(set), defaultdict(set)
    for rec in found.values():
        by_sha[rec['sha']].add(slug_name(rec))
        rec['ahash'] = ahash(rec['jpeg'])
        by_hash[(urllib.parse.urlparse(rec['page']).netloc, rec['ahash'])].add(slug_name(rec))
    dropped = [pid for pid, rec in found.items()
               if len(by_sha[rec['sha']]) > 1 or len(by_hash[(urllib.parse.urlparse(rec['page']).netloc, rec['ahash'])]) > 1]
    for pid in dropped:
        del found[pid]
    stats['dropped: image shared by two names'] = len(dropped)

    today = datetime.date.today().isoformat()
    per_state = defaultdict(dict)
    for pid, rec in found.items():
        per_state[rec['state']][pid] = rec
    os.makedirs(os.path.join(ROOT, 'research', 'photos'), exist_ok=True)
    for st, recs in sorted(per_state.items()):
        photos = on_file.get(st) or {}
        for pid, rec in recs.items():
            photos[pid] = f'data:{MIME};base64,' + base64.b64encode(rec['jpeg']).decode()
        write_photos(st, photos)
        prov_path = os.path.join(ROOT, 'research', 'photos', f'{st}.json')
        prov = json.load(open(prov_path, encoding='utf8')) if os.path.exists(prov_path) else {}
        for pid, rec in recs.items():
            prov[pid] = {'name': rec['name'], 'page': rec['page'], 'image': rec['image'], 'match': rec['match'], 'read': today}
        with open(prov_path, 'w', encoding='utf8') as f:
            json.dump(dict(sorted(prov.items())), f, indent=1, ensure_ascii=False)
            f.write('\n')
        if args.sheets:
            sheet(st, [(pid, rec['jpeg'], rec['name'], rec['match']) for pid, rec in sorted(recs.items())])
    print(f'new portraits: {len(found)} in {len(per_state)} states; by match: {dict(Counter(r["match"] for r in found.values()))}')
    print('by state: ' + ', '.join(f'{st} {len(r)}' for st, r in sorted(per_state.items())))
    for k, v in stats.most_common():
        print(f'  {v:6d}  {k}')


if __name__ == '__main__':
    main()
