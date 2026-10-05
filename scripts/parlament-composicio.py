#!/usr/bin/env python3
"""Extreu la composició actual del Parlament de Catalunya (grups i diputats)
de parlament.cat i genera:

  composicio-parlament-xv.json   (format d'importació v1)
  grups.csv / diputats.csv       (format d'importació v1)
  composicio-parlament-xv.md     (document llegible en català)

Ús:
  python3 scripts/parlament-composicio.py --legislatura 15 --out <dir> [--cache <dir>] [--delay 0.5]

Només biblioteca estàndard (urllib + html.parser). Respecta HTTPS_PROXY i
SSL_CERT_FILE de l'entorn. Amb --cache es guarden/reutilitzen els HTML.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.request
from html.parser import HTMLParser

BASE = "https://www.parlament.cat"
UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/124.0 Safari/537.36")

URL_GRUPS = BASE + "/web/composicio/grups-parlamentaris/index.html"
URL_GRUP = BASE + "/web/composicio/grups-parlamentaris/grup-parlamentari/index.html?p_codi={codi}&p_legislatura={leg}"
URL_FITXA = BASE + "/web/composicio/diputats-fitxa/index.html?p_codi={codi}"
URL_PLE = BASE + "/web/composicio/ple-parlament/composicio-actual/index.html"

# Colors orientatius (opcionals al format) per sigles.
COLORS = {
    "PSC-Units": "#e73b39", "Junts": "#00c3b2", "ERC": "#ffb232", "PPC": "#1d84ce",
    "VOX": "#63be21", "Comuns": "#c3113b", "CUP-DT": "#ffed00", "Mixt": "#1e3a8a",
}
# Sigles per si l'àncora de la pàgina de grups no hi és.
SIGLES_PER_NOM = [
    ("Socialistes", "PSC-Units"), ("Junts", "Junts"), ("Esquerra Republicana", "ERC"),
    ("Partit Popular", "PPC"), ("VOX", "VOX"), ("Comuns", "Comuns"),
    ("Candidatura d'Unitat Popular", "CUP-DT"), ("Grup Mixt", "Mixt"),
]


# --------------------------------------------------------------------------- HTTP

class Fetcher:
    def __init__(self, delay: float, cache: str | None, verbose: bool):
        self.delay = delay
        self.cache = cache
        self.verbose = verbose
        self._last = 0.0
        if cache:
            os.makedirs(cache, exist_ok=True)

    def get(self, url: str) -> str:
        path = None
        if self.cache:
            path = os.path.join(self.cache, hashlib.sha1(url.encode()).hexdigest()[:16] + ".html")
            if os.path.exists(path):
                with open(path, "rb") as f:
                    return self._decode(f.read())
        wait = self.delay - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        last_err = None
        for attempt in range(4):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ca,es;q=0.8"})
                with urllib.request.urlopen(req, timeout=60) as r:
                    raw = r.read()
                break
            except Exception as e:  # noqa: BLE001
                last_err = e
                time.sleep(2 * (attempt + 1))
        else:
            raise RuntimeError(f"No s'ha pogut descarregar {url}: {last_err}")
        self._last = time.monotonic()
        if self.verbose:
            print(f"  GET {url} ({len(raw)} B)", file=sys.stderr)
        if path:
            with open(path, "wb") as f:
                f.write(raw)
        return self._decode(raw)

    @staticmethod
    def _decode(raw: bytes) -> str:
        m = re.search(rb'charset=["\']?([\w-]+)', raw[:3000])
        enc = m.group(1).decode() if m else "iso-8859-1"
        try:
            return raw.decode(enc)
        except (LookupError, UnicodeDecodeError):
            return raw.decode("iso-8859-1", errors="replace")


# --------------------------------------------------------------------------- mini DOM

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class Node:
    __slots__ = ("tag", "attrs", "children", "parent")

    def __init__(self, tag, attrs=None, parent=None):
        self.tag = tag
        self.attrs = dict(attrs or {})
        self.children: list = []
        self.parent = parent

    def cls(self) -> list[str]:
        return (self.attrs.get("class") or "").split()

    def iter(self):
        for c in self.children:
            if isinstance(c, Node):
                yield c
                yield from c.iter()

    def find_all(self, tag=None, cls=None, pred=None):
        for n in self.iter():
            if tag and n.tag != tag:
                continue
            if cls and cls not in n.cls():
                continue
            if pred and not pred(n):
                continue
            yield n

    def find(self, tag=None, cls=None, pred=None):
        return next(self.find_all(tag, cls, pred), None)

    def elems(self, tag=None):
        return [c for c in self.children if isinstance(c, Node) and (tag is None or c.tag == tag)]

    def text(self, skip=("script", "style")) -> str:
        out = []

        def walk(n):
            for c in n.children:
                if isinstance(c, str):
                    out.append(c)
                elif c.tag not in skip:
                    if c.tag in ("br", "p", "li", "h3", "dt", "dd"):
                        out.append(" ")
                    walk(c)
        walk(self)
        return norm("".join(out))

    def own_text(self) -> str:
        """Text excloent les sub-llistes (ul/ol) niades."""
        out = []

        def walk(n):
            for c in n.children:
                if isinstance(c, str):
                    out.append(c)
                elif c.tag not in ("ul", "ol", "script", "style"):
                    walk(c)
        walk(self)
        return norm("".join(out))


class DomBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root")
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.cur)
        self.cur.children.append(n)
        if tag not in VOID:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        self.cur.children.append(Node(tag, attrs, self.cur))

    def handle_endtag(self, tag):
        n = self.cur
        while n is not None and n.tag != tag:
            n = n.parent
        if n is not None and n.parent is not None:
            self.cur = n.parent

    def handle_data(self, data):
        self.cur.children.append(data)


def parse(htmltext: str) -> Node:
    b = DomBuilder()
    b.feed(htmltext)
    b.close()
    return b.root


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").replace("\xa0", " ")).strip()


def absurl(u: str | None) -> str | None:
    if not u:
        return None
    u = html.unescape(u).strip()
    if u.startswith("//"):
        return "https:" + u
    if u.startswith("/"):
        return BASE + u
    return u


def qparam(u: str, name: str) -> str | None:
    m = re.search(r"[?&](?:amp;)?" + re.escape(name) + r"=([^&#]+)", u or "")
    return m.group(1) if m else None


def iso(d: str | None) -> str | None:
    if not d:
        return None
    m = re.match(r"(\d{1,2})[./](\d{1,2})[./](\d{4})", d.strip())
    return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}" if m else None


TRACTAMENTS = r"^(?:M\.\s*H\.|Molt Hble\.|H\.|Il·lm[a]?\.|Il\.lm[a]?\.|I\.|Excm[a]?\.)\s*(?:Sr\.|Sra\.)\s*"


def split_tractament(s: str) -> tuple[str | None, str]:
    s = norm(s)
    m = re.match(TRACTAMENTS, s)
    if m:
        return m.group(0).strip(), s[m.end():].strip()
    m = re.match(r"^(Sr\.|Sra\.)\s*", s)
    if m:
        return m.group(0).strip(), s[m.end():].strip()
    return None, s


PARTICLES = {"i", "y", "de", "del", "la", "las", "los", "el", "dels", "d'", "van", "von", "da", "dos", "ben"}
# Casos on l'heurística falla (cognoms compostos sense partícula entre ells).
NOMS_EXCEPCIONS = {"Ignacio Garriga Vaz de Concicao": ("Ignacio", "Garriga Vaz de Concicao")}


def split_nom(full: str) -> tuple[str, str]:
    """Heurística: els dos darrers cognoms (amb partícules 'i', 'de la'...) són cognoms."""
    if full in NOMS_EXCEPCIONS:
        return NOMS_EXCEPCIONS[full]
    toks = full.split()
    if len(toks) <= 2:
        return (toks[0] if toks else "", " ".join(toks[1:]))
    i = len(toks)
    surnames = 0
    while i > 1 and surnames < 2:
        i -= 1  # agafa un cognom
        surnames += 1
        while i > 1 and toks[i - 1].lower() in PARTICLES:
            i -= 1
    # no deixar el nom buit ni començar els cognoms amb partícula sobrant
    if i < 1:
        i = 1
    return " ".join(toks[:i]), " ".join(toks[i:])


# --------------------------------------------------------------------------- grups

def parse_grups_index(htmltext: str, leg: int) -> list[dict]:
    grups = []
    # l'àncora <a name="GP_xxx"> precedeix cada <li> del grup
    for m in re.finditer(r'(?:<a name="([^"]+)"></a>\s*)?<li[^>]*>\s*<h3><a href="([^"]*grup-parlamentari/index\.html\?[^"]+)"[^>]*>(.*?)</a>',
                         htmltext, re.S):
        anchor, href, nom = m.group(1), html.unescape(m.group(2)), norm(html.unescape(re.sub("<[^>]+>", "", m.group(3))))
        if qparam(href, "p_legislatura") not in (None, str(leg)):
            continue
        codi = qparam(href, "p_codi")
        sig = None
        if anchor:
            sig = re.sub(r"^(GP|G)_", "", anchor)
        if not sig:
            sig = next((s for k, s in SIGLES_PER_NOM if k.lower() in nom.lower()), None)
        grups.append({"codi": codi, "nom": nom, "sigles": sig})
    return grups


def parse_grup(htmltext: str) -> dict:
    root = parse(htmltext)
    out = {"email": None, "logo": None, "partits": [], "membres": []}
    em = root.find("ul", "grup_parla_list")
    if em:
        a = em.find("a", pred=lambda n: (n.attrs.get("href") or "").startswith("mailto:"))
        if a:
            out["email"] = a.attrs["href"][7:]
    logo = root.find("img", "composicio_logo_gp")
    if logo:
        out["logo"] = absurl(logo.attrs.get("src"))
    for ul in root.find_all("ul", "partits_grup_parla"):
        links = [(norm(a.text()), absurl(a.attrs.get("href"))) for a in ul.find_all("a")]
        if links:
            out["partits"].append({"nom": links[0][0], "web": links[0][1],
                                   "xarxes": [{"text": t, "url": u} for t, u in links[1:]]})
    seen = set()
    for li in root.find_all("li"):
        h2 = li.find("h2")
        if not h2:
            continue
        a = h2.find("a")
        if not a or "diputats-fitxa" not in (a.attrs.get("href") or ""):
            continue
        codi = qparam(a.attrs["href"], "p_codi")
        if codi in seen:
            continue
        seen.add(codi)
        img = li.find("img", "foto_fitxa")
        carrec = None
        for p in li.find_all("p", "marg-0"):
            t = p.text()
            if t:
                carrec = t
        tract, nom = split_tractament(a.text())
        out["membres"].append({"codi": codi, "nomTractament": a.text(), "tractament": tract,
                               "nomComplet": nom, "carrecGrup": carrec,
                               "foto": absurl(img.attrs.get("src")) if img else None})
    return out


# --------------------------------------------------------------------------- fitxa

XARXA_CLASSES = {
    "twitter": "x", "x": "x", "instagram": "instagram", "facebook": "facebook", "tiktok": "tiktok",
    "youtube": "youtube", "linkedin": "linkedin", "bluesky": "bluesky", "telegram": "telegram",
    "mastodon": "mastodon", "threads": "threads", "flickr": "flickr",
}
XARXA_DOMINIS = [
    ("twitter.com", "x"), ("x.com", "x"), ("instagram.com", "instagram"), ("facebook.com", "facebook"),
    ("tiktok.com", "tiktok"), ("youtube.com", "youtube"), ("youtu.be", "youtube"), ("linkedin.com", "linkedin"),
    ("bsky.app", "bluesky"), ("t.me", "telegram"), ("telegram.me", "telegram"), ("threads.net", "threads"),
]


def sections(root: Node) -> dict[str, list[Node]]:
    """Agrupa els nodes germans de la columna central per <a name="..."> previ."""
    h1 = root.find("h1", "titol_pagina")
    container = h1.parent if h1 is not None and h1.parent is not None else root
    res: dict[str, list[Node]] = {}
    cur = "_inici"
    for c in container.children:
        if not isinstance(c, Node):
            continue
        if c.tag == "a" and c.attrs.get("name") and not c.children:
            cur = c.attrs["name"]
            continue
        res.setdefault(cur, []).append(c)
    return res


ABREVIATURES = {"Repr.": "Representant"}


def parse_periodes(text: str) -> list[dict]:
    """'Membre. Alta: 10.06.2024, BOPC, 3. Baixa: 19.08.2024. President. Alta: 19.08.2024.'"""
    for ab, full in ABREVIATURES.items():
        text = text.replace(ab + " ", full + " ")
    out = []
    toks = re.findall(r"([^.]+?)\.\s*Alta:?\s*(\d{1,2}\.\d{1,2}\.\d{4})(.*?)(?=(?:[^.]+?\.\s*Alta:)|$)", text)
    for carrec, alta, rest in toks:
        mb = re.search(r"Baixa:?\s*(\d{1,2}\.\d{1,2}\.\d{4})", rest)
        out.append({"carrec": norm(carrec).strip(". ,"), "desde": iso(alta), "fins": iso(mb.group(1)) if mb else None})
    return out


def parse_carrec_li(li: Node) -> list[dict]:
    out = []
    a = None
    for c in li.children:
        if isinstance(c, Node) and c.tag == "a":
            a = c
            break
    txt = li.own_text()
    organ_txt = a.text() if a is not None else None
    if organ_txt and txt.startswith(organ_txt):
        rest = txt[len(organ_txt):].lstrip(". ")
        organ = organ_txt
    else:
        m = re.match(r"(.+?)\.\s+(?=[^.]*\.\s*Alta:)", txt)
        organ = m.group(1) if m else txt
        rest = txt[len(organ):].lstrip(". ") if m else ""
    for p in parse_periodes(rest):
        out.append({"organ": organ, "carrec": p["carrec"], "desde": p["desde"], "fins": p["fins"],
                    "url": absurl(a.attrs.get("href")) if a is not None else None})
    for sub in li.elems("ul"):
        for sli in sub.elems("li"):
            for c in parse_carrec_li(sli):
                c.setdefault("context", organ)
                out.append(c)
    return out


def parse_fitxa(htmltext: str, codi: str) -> dict:
    root = parse(htmltext)
    d: dict = {"codi": codi}
    h1 = root.find("h1", "titol_pagina")
    tract, nom = split_tractament(h1.text() if h1 else "")
    d["tractament"] = tract
    secs = sections(root)

    # --- filiació
    fil = next((n for n in secs.get("filiacio", []) if "fitxa_parlamentari" in n.cls()), None)
    if fil is not None:
        img = fil.find("img", "foto_fitxa")
        if img is not None:
            d["foto"] = absurl(img.attrs.get("src"))
            alt = norm(img.attrs.get("alt", ""))
            if alt.startswith("Fotografia de "):
                nom = alt[len("Fotografia de "):]
        dl_items = {}
        for dl in fil.find_all("dl"):
            key = None
            for c in dl.elems():
                if c.tag == "dt":
                    key = c.text().rstrip(": ").strip()
                elif c.tag == "dd" and key:
                    dl_items[key] = c
        d["_dl"] = sorted(dl_items)
        if "Llista Electoral" in dl_items:
            d["llistaElectoral"] = dl_items["Llista Electoral"].text()
        if "Partit Polític" in dl_items:
            d["partitPolitic"] = dl_items["Partit Polític"].text()
        if "Circumscripció" in dl_items:
            c = dl_items["Circumscripció"].text()
            d["circumscripcio"] = re.sub(r"^Circumscripció electoral de\s*", "", c).strip() or c
        gp = dl_items.get("Grup parlamentari")
        if gp is not None:
            a = gp.find("a")
            d["grupNomFitxa"] = a.text() if a is not None else None
            d["grupCodiFitxa"] = qparam(a.attrs.get("href", ""), "p_codi") if a is not None else None
            txt = gp.text()
            if d["grupNomFitxa"] and txt.startswith(d["grupNomFitxa"]):
                txt = txt[len(d["grupNomFitxa"]):].lstrip(". ")
            d["periodesGrup"] = parse_periodes(txt)
        leg = dl_items.get("Membre de la legislatura")
        if leg is not None:
            d["legislatures"] = [a.text() for a in leg.find_all("a")]
        for k, v in dl_items.items():
            if k not in ("Llista Electoral", "Partit Polític", "Circumscripció", "Grup parlamentari",
                         "Membre de la legislatura"):
                d.setdefault("altresFiliacio", {})[k] = v.text()
    d["nomComplet"] = nom

    # --- càrrecs
    carrecs = []
    for n in secs.get("carrecs", []):
        if "fitxa_parlamentari" not in n.cls():
            continue
        for ul in n.elems("ul"):
            for li in ul.elems("li"):
                carrecs.extend(parse_carrec_li(li))
    d["carrecs"] = carrecs

    # --- contacte
    xarxes, web, email, adreces, altres = {}, None, None, None, []
    actualitzacio = None
    for n in secs.get("contacte", []):
        t = n.text()
        m = re.search(r"Data d'actualització de les dades personals:\s*(\S+)", t)
        if m:
            actualitzacio = iso(m.group(1))
        if "fitxa_parlamentari" not in n.cls():
            continue
        for dl in n.find_all("dl"):
            dt_ = dl.find("dt")
            dd = dl.find("dd")
            if dt_ is not None and dd is not None and "Adre" in dt_.text():
                adreces = dd.text()
        for li in n.find_all("li"):
            a = li.find("a")
            if a is None:
                continue
            href = absurl(a.attrs.get("href") or "")
            if not href:
                continue
            if href.startswith("mailto:"):
                email = email or href[7:].strip()
                continue
            kind = next((XARXA_CLASSES[c] for c in li.cls() if c in XARXA_CLASSES), None)
            if not kind:
                host = re.sub(r"^https?://(www\.)?", "", href).split("/")[0].lower()
                kind = next((k for dom, k in XARXA_DOMINIS if host == dom or host.endswith("." + dom)), None)
            if kind:
                xarxes.setdefault(kind, href)
            elif web is None and ("web" in li.cls() or "blog" in li.cls() or "pagina" in " ".join(li.cls())):
                web = href
            elif web is None:
                web = href
            else:
                altres.append(href)
    d.update({"email": email, "web": web, "xarxes": xarxes, "adreca": adreces, "altresEnllacos": altres or None,
              "dataActualitzacioDades": actualitzacio})

    # --- biografia
    bio_secs = []
    for n in secs.get("biografia", []):
        if "fitxa_parlamentari" not in n.cls():
            continue
        cur = None
        for el in n.iter():
            if el.tag == "h3":
                cur = {"titol": el.text(), "text": ""}
                bio_secs.append(cur)
            elif el.tag == "p" and "text" in el.cls() and not el.find("h3"):
                t = el.text()
                if not t:
                    continue
                if cur is None:
                    cur = {"titol": None, "text": ""}
                    bio_secs.append(cur)
                cur["text"] = (cur["text"] + " " + t).strip()
    d["biografiaSeccions"] = bio_secs or None
    if bio_secs:
        parts = [s["text"] for s in bio_secs
                 if s["titol"] is None or re.match(r"(Naixement|Formació)", s["titol"] or "")]
        short = " ".join(p for p in parts if p) or bio_secs[0]["text"]
        if len(short) > 700:
            cut = short[:700]
            short = cut[:cut.rfind(". ") + 1] if ". " in cut else cut + "…"
        d["biografia"] = short
    else:
        d["biografia"] = None
    return d


# --------------------------------------------------------------------------- ple

def parse_ple(htmltext: str) -> dict[str, str]:
    out = {}
    for m in re.finditer(r'diputats-fitxa/index\.html\?p_codi=(\d+)[^"]*"[^>]*>([^<]+)</a>', htmltext):
        out.setdefault(m.group(1), norm(html.unescape(m.group(2))))
    return out


# --------------------------------------------------------------------------- muntatge

def carrec_actual(periodes: list[dict]) -> tuple[str | None, str | None]:
    """Retorna (càrrec actual al grup, data d'alta més antiga al grup)."""
    if not periodes:
        return None, None
    actius = [p for p in periodes if not p["fins"]]
    alta = min((p["desde"] for p in periodes if p["desde"]), default=None)
    cur = actius[-1]["carrec"] if actius else None
    return cur, alta


def build(leg: int, f: Fetcher, log) -> dict:
    log("Llista de grups…")
    grups_idx = parse_grups_index(f.get(URL_GRUPS), leg)
    grups, diputats, avisos = [], {}, []
    for g in grups_idx:
        url = URL_GRUP.format(codi=g["codi"], leg=leg)
        log(f"Grup {g['codi']} {g['nom']}…")
        info = parse_grup(f.get(url))
        es_mixt = "mixt" in g["nom"].lower()
        carrecs = [{"carrec": m["carrecGrup"], "diputatCodi": m["codi"], "nom": m["nomComplet"]}
                   for m in info["membres"] if m["carrecGrup"]]
        grups.append({
            "codi": g["codi"], "nom": g["nom"], "sigles": g["sigles"], "color": COLORS.get(g["sigles"]),
            "tipus": "MIXT" if es_mixt else "GRUP", "grupPareCodi": None,
            "nDiputats": len(info["membres"]), "carrecs": carrecs, "url": url,
            "dataConstitucio": None, "email": info["email"], "logo": info["logo"],
            "partits": info["partits"] or None,
        })
        for m in info["membres"]:
            if m["codi"] in diputats:
                avisos.append(f"Diputat {m['codi']} apareix a més d'un grup ({diputats[m['codi']]['grupCodi']} i {g['codi']}).")
                continue
            diputats[m["codi"]] = {"codi": m["codi"], "grupCodi": g["codi"], "_llista": m}

    log("Composició del Ple (contrast)…")
    ple = parse_ple(f.get(URL_PLE))
    no_grup = [c for c in ple if c not in diputats]
    for c in no_grup:
        diputats[c] = {"codi": c, "grupCodi": None, "_llista": {"nomTractament": ple[c]}}
    no_ple = [c for c in diputats if c not in ple]

    log(f"Fitxes de {len(diputats)} diputats…")
    out_dips = []
    for i, (codi, base) in enumerate(diputats.items(), 1):
        url = URL_FITXA.format(codi=codi)
        fx = parse_fitxa(f.get(url), codi)
        if i % 20 == 0:
            log(f"  {i}/{len(diputats)}")
        li = base["_llista"]
        grup_codi = base["grupCodi"] or fx.get("grupCodiFitxa")
        if base["grupCodi"] and fx.get("grupCodiFitxa") and fx["grupCodiFitxa"] != base["grupCodi"]:
            avisos.append(f"{codi}: grup segons pàgina de grup {base['grupCodi']} ≠ fitxa {fx['grupCodiFitxa']}.")
        cg_fitxa, alta = carrec_actual(fx.get("periodesGrup") or [])
        carrec_grup = li.get("carrecGrup") or (cg_fitxa if cg_fitxa and cg_fitxa != "Membre" else None)
        nom_complet = fx.get("nomComplet") or li.get("nomComplet")
        nom, cognoms = split_nom(nom_complet)
        out_dips.append({
            "codi": codi, "nom": nom, "cognoms": cognoms, "nomComplet": nom_complet,
            "tractament": fx.get("tractament") or li.get("tractament"),
            "grupCodi": grup_codi, "circumscripcio": fx.get("circumscripcio"),
            "partit": fx.get("partitPolitic") or fx.get("llistaElectoral"),
            "llistaElectoral": fx.get("llistaElectoral"), "carrecGrup": carrec_grup,
            "carrecs": [{k: v for k, v in c.items() if k in ("organ", "carrec", "desde", "fins", "url", "context")}
                        for c in fx["carrecs"]],
            "periodesGrup": fx.get("periodesGrup"),
            "dataAlta": alta, "dataBaixa": None,
            "email": fx.get("email"), "web": fx.get("web"), "xarxes": fx.get("xarxes") or {},
            "foto": fx.get("foto") or li.get("foto"), "adreca": fx.get("adreca"),
            "altresEnllacos": fx.get("altresEnllacos"),
            "legislatures": fx.get("legislatures"),
            "biografia": fx.get("biografia"), "biografiaSeccions": fx.get("biografiaSeccions"),
            "dataActualitzacioDades": fx.get("dataActualitzacioDades"),
            "altresFiliacio": fx.get("altresFiliacio"),
            "url": url,
        })
    return {"grups": grups, "diputats": out_dips, "ple": ple, "noGrup": no_grup, "noPle": no_ple, "avisos": avisos}


# --------------------------------------------------------------------------- sortides

def write_json(path, leg, res, generat):
    doc = {"versio": 1, "legislatura": leg, "font": "parlament.cat", "generatAt": generat,
           "grups": res["grups"], "diputats": res["diputats"]}
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=2)
        fh.write("\n")


def write_csvs(outdir, res):
    gmap = {g["codi"]: g for g in res["grups"]}
    with open(os.path.join(outdir, "grups.csv"), "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, quoting=csv.QUOTE_MINIMAL)
        w.writerow(["codi", "nom", "sigles", "color", "tipus", "grup_pare_codi", "n_diputats", "url", "data_constitucio"])
        for g in res["grups"]:
            w.writerow([g["codi"], g["nom"], g["sigles"] or "", g["color"] or "", g["tipus"],
                        g["grupPareCodi"] or "", g["nDiputats"], g["url"], g["dataConstitucio"] or ""])
    cols = ["codi", "nom", "cognoms", "nom_complet", "grup_codi", "grup_nom", "grup_sigles", "circumscripcio",
            "partit", "carrec_grup", "data_alta", "data_baixa", "email", "web", "x", "instagram", "facebook",
            "tiktok", "youtube", "linkedin", "foto", "url"]
    with open(os.path.join(outdir, "diputats.csv"), "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, quoting=csv.QUOTE_MINIMAL)
        w.writerow(cols)
        for d in res["diputats"]:
            g = gmap.get(d["grupCodi"], {})
            x = d["xarxes"]
            w.writerow([d["codi"], d["nom"], d["cognoms"], d["nomComplet"], d["grupCodi"] or "",
                        g.get("nom", ""), g.get("sigles", "") or "", d["circumscripcio"] or "", d["partit"] or "",
                        d["carrecGrup"] or "", d["dataAlta"] or "", d["dataBaixa"] or "", d["email"] or "",
                        d["web"] or "", x.get("x", ""), x.get("instagram", ""), x.get("facebook", ""),
                        x.get("tiktok", ""), x.get("youtube", ""), x.get("linkedin", ""), d["foto"] or "", d["url"]])


def md_esc(s):
    return (s or "").replace("|", "\\|")


def fmt_data(d):
    if not d:
        return ""
    y, m, dd = d.split("-")
    return f"{dd}/{m}/{y}"


ORDRE_CARREC = ["President", "Presidenta", "Portaveu", "Portaveu adjunt", "Portaveu adjunta"]


def curt_organ(o: str) -> str:
    o = re.sub(r"\s*\([A-Z0-9-]+\)$", "", o)
    o = re.sub(r"\bComissió (d'|de |del )", r"C. \1", o)
    return o


def resum_carrecs(carrecs: list[dict], maxn: int = 5) -> str:
    """Resum llegible dels càrrecs vigents, ordenats per rellevància."""
    items = []
    for c in carrecs:
        if c["fins"]:
            continue
        o, r = curt_organ(c["organ"]), c["carrec"]
        m = re.match(r"Portaveus dels grups parlamentaris (?:en|a|de) (?:la |el )?(.+)", o, re.I)
        if m:
            txt, rank = f"portaveu a {m.group(1)}", 3
        elif o.startswith("Departament"):
            txt, rank = f"{r} ({o})", 0
        elif o == "Presidència i Mesa":
            txt, rank = f"{r} (Mesa del Parlament)", 0
        elif o.startswith("Mesa de "):
            txt, rank = f"{r.lower()} de {o[len('Mesa de '):]}", 2
        elif o in ("Junta de Portaveus", "Diputació Permanent") or o.startswith("Mesa"):
            txt, rank = (o if r == "Membre" else f"{o} ({r.lower()})"), 1
        elif r == "Membre":
            txt, rank = o, 5
        else:
            txt, rank = f"{o} ({r.lower()})", 4
        items.append((rank, txt))
    seen, out = set(), []
    for _, t in sorted(items, key=lambda x: x[0]):
        if t not in seen:
            seen.add(t)
            out.append(t)
    res = "; ".join(out[:maxn])
    if len(out) > maxn:
        res += f"; +{len(out) - maxn} més"
    return res


def write_md(path, leg, res, generat):
    grups = res["grups"]
    dips = res["diputats"]
    by_g: dict = {}
    for d in dips:
        by_g.setdefault(d["grupCodi"], []).append(d)
    total = len(dips)
    L = []
    L.append(f"# Composició del Parlament de Catalunya — XV legislatura" if leg == 15 else
             f"# Composició del Parlament de Catalunya — legislatura {leg}")
    L.append("")
    L.append(f"Font: [parlament.cat]({URL_GRUPS}) · Dades extretes el {generat[:10]} "
             f"({generat[11:16]} UTC) · {len(grups)} grups · {total} diputats.")
    L.append("")
    L.append("## Resum per grups")
    L.append("")
    L.append("| Grup | Sigles | Escons | President/a | Portaveu(s) |")
    L.append("|---|---|---:|---|---|")
    for g in sorted(grups, key=lambda g: -g["nDiputats"]):
        pres = [c for c in g["carrecs"] if re.match(r"President", c["carrec"])]
        port = [c for c in g["carrecs"] if "ortaveu" in c["carrec"] and not re.match(r"President", c["carrec"])]
        pres_s = "; ".join(f"{c['nom']}" + (f" ({c['carrec']})" if c["carrec"] not in ("President", "Presidenta") else "")
                           for c in pres)
        port_s = "; ".join(f"{c['nom']} ({c['carrec'].lower()})" if c["carrec"] not in ("Portaveu",) else c["nom"]
                           for c in port)
        if not port_s:
            port_s = "; ".join(c["nom"] for c in pres if "ortaveu" in c["carrec"])
        L.append(f"| [{md_esc(g['nom'])}](#{slug(g['nom'])}) | {md_esc(g['sigles'])} | {g['nDiputats']} | "
                 f"{md_esc(pres_s)} | {md_esc(port_s)} |")
    suma = sum(g["nDiputats"] for g in grups)
    L.append(f"| **Total** | | **{suma}** | | |")
    L.append("")

    # Circumscripcions
    circ: dict = {}
    for d in dips:
        circ.setdefault(d["circumscripcio"] or "(desconeguda)", 0)
        circ[d["circumscripcio"] or "(desconeguda)"] += 1
    L.append("### Escons per circumscripció i grup")
    L.append("")
    cnoms = [c for c in ("Barcelona", "Girona", "Lleida", "Tarragona") if c in circ] + \
        sorted(c for c in circ if c not in ("Barcelona", "Girona", "Lleida", "Tarragona"))
    L.append("| Grup | " + " | ".join(cnoms) + " | Total |")
    L.append("|---|" + "---:|" * (len(cnoms) + 1))
    for g in sorted(grups, key=lambda g: -g["nDiputats"]):
        row = [sum(1 for d in by_g.get(g["codi"], []) if (d["circumscripcio"] or "(desconeguda)") == c) for c in cnoms]
        L.append(f"| {md_esc(g['sigles'] or g['nom'])} | " + " | ".join(map(str, row)) + f" | {sum(row)} |")
    L.append("| **Total** | " + " | ".join(f"**{circ[c]}**" for c in cnoms) + f" | **{total}** |")
    L.append("")

    # Comprovació
    L.append("### Comprovació d'escons")
    L.append("")
    ok = suma == 135 and total == 135 and len(res["ple"]) == 135 and not res["noGrup"] and not res["noPle"]
    L.append(f"- Suma d'escons dels grups: **{suma}** (esperat: 135) {'✅' if suma == 135 else '⚠️'}")
    L.append(f"- Diputats a la pàgina del Ple (composició actual): **{len(res['ple'])}**")
    L.append(f"- Diputats amb fitxa extreta: **{total}**")
    if res["noGrup"]:
        L.append(f"- Diputats del Ple que no surten a cap pàgina de grup: "
                 + ", ".join(f"{res['ple'][c]} ({c})" for c in res["noGrup"]))
    if res["noPle"]:
        L.append(f"- Diputats de grups que no surten al Ple: " + ", ".join(res["noPle"]))
    if ok:
        L.append("- Totes les fonts quadren: 135 escons, cap diputat sense grup (no hi ha diputats no adscrits) "
                 "i cap duplicat.")
    else:
        L.append("- ⚠️ Hi ha discrepàncies; vegeu la llista anterior.")
    mixt = [g for g in grups if g["tipus"] == "MIXT"]
    for g in mixt:
        partits = sorted({d["partit"] for d in by_g.get(g["codi"], []) if d["partit"]})
        L.append(f"- El {g['nom']} té {g['nDiputats']} diputats ({', '.join(partits)}); "
                 "el web no hi mostra subgrups.")
    for a in res["avisos"]:
        L.append(f"- Avís: {a}")
    L.append("")

    # Mesa del Parlament (derivada dels càrrecs de les fitxes)
    mesa = []
    for d in dips:
        for c in d["carrecs"]:
            if c["organ"] == "Presidència i Mesa" and not c["fins"]:
                mesa.append((c["carrec"], d))
    if mesa:
        ordre = ["President", "Vicepresident", "Secret"]
        mesa.sort(key=lambda x: (next((i for i, o in enumerate(ordre) if x[0].startswith(o)), 9),
                                 0 if "primer" in x[0] else 1 if "segon" in x[0] else 2 if "tercer" in x[0] else 3))
        gmap = {g["codi"]: g for g in grups}
        L.append("### Mesa del Parlament")
        L.append("")
        L.append("| Càrrec | Diputat/da | Grup |")
        L.append("|---|---|---|")
        for c, d in mesa:
            L.append(f"| {c} | [{md_esc(d['nomComplet'])}]({d['url']}) | {md_esc(gmap.get(d['grupCodi'], {}).get('sigles'))} |")
        L.append("")

    # Seccions per grup
    for g in sorted(grups, key=lambda g: -g["nDiputats"]):
        L.append(f"## {g['nom']}")
        L.append("")
        meta = [f"**Sigles:** {g['sigles']}", f"**Escons:** {g['nDiputats']}"]
        if g.get("email"):
            meta.append(f"**Correu:** {g['email']}")
        meta.append(f"[Pàgina del grup]({g['url']})")
        L.append(" · ".join(meta))
        if g.get("partits"):
            L.append("")
            L.append("Formacions: " + "; ".join(
                f"[{p['nom']}]({p['web']})" if p.get("web") else p["nom"] for p in g["partits"]))
        L.append("")
        members = by_g.get(g["codi"], [])

        def key(d):
            cg = d["carrecGrup"] or ""
            rank = next((i for i, c in enumerate(ORDRE_CARREC) if cg.startswith(c)), 9 if not cg else 8)
            return (rank, d["cognoms"].lower())
        members.sort(key=key)
        L.append("| Diputat/da | Circ. | Càrrec al grup | Principals càrrecs | Contacte i xarxes |")
        L.append("|---|---|---|---|---|")
        for d in members:
            prin = resum_carrecs(d["carrecs"])
            cont = []
            if d["email"]:
                cont.append(f"[correu](mailto:{d['email']})")
            if d["web"]:
                cont.append(f"[web]({d['web']})")
            for k, u in d["xarxes"].items():
                cont.append(f"[{k}]({u})")
            L.append(f"| [{md_esc(d['nomComplet'])}]({d['url']}) | {md_esc(d['circumscripcio'])} | "
                     f"{md_esc(d['carrecGrup'])} | {md_esc(prin)} | {' · '.join(cont)} |")
        L.append("")
    L.append("---")
    L.append("")
    L.append("Notes: «nom» i «cognoms» es separen per heurística (el web només dona el nom complet). "
             "«Data d'alta» = primera alta al grup parlamentari segons la fitxa. Els càrrecs mostrats són "
             "els vigents; el JSON inclou també els càrrecs finalitzats amb dates.")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(L) + "\n")


def slug(s: str) -> str:
    s = s.lower()
    s = re.sub(r"[^\w\s-]", "", s, flags=re.U)
    return re.sub(r"\s+", "-", s.strip())


def validate(res) -> list[str]:
    errs = []
    codis = [d["codi"] for d in res["diputats"]]
    if len(codis) != len(set(codis)):
        errs.append("Codis de diputat duplicats")
    gc = {g["codi"] for g in res["grups"]}
    if len(gc) != len(res["grups"]):
        errs.append("Codis de grup duplicats")
    for d in res["diputats"]:
        if d["grupCodi"] not in gc:
            errs.append(f"Diputat {d['codi']} amb grupCodi inexistent: {d['grupCodi']}")
        if not d["nomComplet"]:
            errs.append(f"Diputat {d['codi']} sense nom")
    suma = sum(g["nDiputats"] for g in res["grups"])
    if suma != 135:
        errs.append(f"Suma d'escons {suma} ≠ 135")
    return errs


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--legislatura", type=int, default=15)
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", help="directori on desar/reutilitzar els HTML descarregats")
    ap.add_argument("--delay", type=float, default=0.5, help="segons entre peticions (defecte 0.5)")
    ap.add_argument("-q", "--quiet", action="store_true")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    def log(m):
        if not args.quiet:
            print(m, file=sys.stderr)

    f = Fetcher(args.delay, args.cache, verbose=False)
    res = build(args.legislatura, f, log)
    generat = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    sufix = "xv" if args.legislatura == 15 else str(args.legislatura)
    write_json(os.path.join(args.out, f"composicio-parlament-{sufix}.json"), args.legislatura, res, generat)
    write_csvs(args.out, res)
    write_md(os.path.join(args.out, f"composicio-parlament-{sufix}.md"), args.legislatura, res, generat)
    errs = validate(res)
    for g in sorted(res["grups"], key=lambda g: -g["nDiputats"]):
        log(f"  {g['sigles'] or g['nom']:<10} {g['nDiputats']:>3}")
    log(f"  Total grups: {sum(g['nDiputats'] for g in res['grups'])} · Ple: {len(res['ple'])} · fitxes: {len(res['diputats'])}")
    for a in res["avisos"]:
        log("AVÍS: " + a)
    for e in errs:
        log("ERROR: " + e)
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())
