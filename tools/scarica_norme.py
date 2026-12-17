#!/usr/bin/env python3
"""Scarica da Normattiva il testo vigente delle norme e lo salva in data/norme/ per la sezione «Norme» dell'app.

Uso (dalla cartella principale del repository):
    python3 tools/scarica_norme.py            # tutte le norme dell'elenco
    python3 tools/scarica_norme.py l241       # solo alcune, per id

Richiede accesso di rete a www.normattiva.it. Usa l'esportazione ufficiale in formato Akoma Ntoso (XML).
Dopo l'esecuzione: aumentare CACHE in sw.js, provare l'app e pubblicare.
"""
import datetime, json, os, re, sys, urllib.parse, urllib.request, http.cookiejar
import xml.etree.ElementTree as ET

BASE = "https://www.normattiva.it"
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "norme")

# id, sigla breve, titolo, descrizione, URN NIR
NORME = [
    ("cost", "Costituzione", "Costituzione della Repubblica italiana", "Principi, diritti, ordinamento della Repubblica",
     "urn:nir:stato:costituzione:1947-12-27"),
    ("l241", "L. 241/1990", "Legge 7 agosto 1990, n. 241", "Procedimento amministrativo e accesso ai documenti",
     "urn:nir:stato:legge:1990-08-07;241"),
    ("dlgs165", "D.Lgs. 165/2001", "Decreto legislativo 30 marzo 2001, n. 165", "Testo unico sul pubblico impiego",
     "urn:nir:stato:decreto.legislativo:2001-03-30;165"),
    ("dpr445", "D.P.R. 445/2000", "D.P.R. 28 dicembre 2000, n. 445", "Documentazione amministrativa e autocertificazione",
     "urn:nir:stato:decreto.del.presidente.della.repubblica:2000-12-28;445"),
    ("l833", "L. 833/1978", "Legge 23 dicembre 1978, n. 833", "Istituzione del Servizio sanitario nazionale",
     "urn:nir:stato:legge:1978-12-23;833"),
    ("dlgs502", "D.Lgs. 502/1992", "Decreto legislativo 30 dicembre 1992, n. 502", "Riordino della disciplina in materia sanitaria",
     "urn:nir:stato:decreto.legislativo:1992-12-30;502"),
]

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
opener.addheaders = [("User-Agent", "Mozilla/5.0 (asl-concorso; studio personale)")]

def get(url):
    with opener.open(url, timeout=60) as r:
        return r.read()

def local(tag):  # nome dell'elemento senza namespace
    return tag.rsplit("}", 1)[-1]

def clean(s):
    return re.sub(r"\s+", " ", s or "").strip()

def child(el, name):
    for c in el:
        if local(c.tag) == name:
            return c
    return None

def text_of(el, skip=("num", "heading")):
    """Testo dell'elemento: ogni comma/paragrafo su una riga."""
    paras = [d for d in el.iter() if local(d.tag) == "paragraph"]
    if paras:
        lines = []
        for p in paras:
            # evita i paragrafi annidati dentro altri paragrafi (già inclusi nel padre)
            lines.append(clean(" ".join(p.itertext())))
        out, seen = [], set()
        for l in lines:
            if l and l not in seen:
                out.append(l); seen.add(l)
        return "\n".join(out)
    parts = [clean(" ".join(c.itertext())) for c in el if local(c.tag) not in skip]
    return "\n".join(p for p in parts if p)

def parse_akn(xml_bytes):
    root = ET.fromstring(xml_bytes)
    parent = {c: p for p in root.iter() for c in p}
    arts = []
    for el in root.iter():
        if local(el.tag) != "article":
            continue
        num = clean(" ".join(child(el, "num").itertext())) if child(el, "num") is not None else ""
        n = re.sub(r"^(art\.?|articolo)\s*", "", num, flags=re.I).strip(" .") or str(len(arts) + 1)
        head = child(el, "heading")
        r = clean(" ".join(head.itertext())).strip("()") if head is not None else ""
        # capo / titolo / sezione di appartenenza (il più vicino)
        cap, p = "", parent.get(el)
        while p is not None and not cap:
            if local(p.tag) in ("chapter", "title", "section", "part"):
                pn, ph = child(p, "num"), child(p, "heading")
                cap = clean(" ".join([" ".join(pn.itertext()) if pn is not None else "",
                                      "– " + " ".join(ph.itertext()) if ph is not None else ""]))
            p = parent.get(p)
        x = text_of(el)
        if x:
            arts.append({"n": n, "r": r, "cap": cap, "x": x})
    return arts

def scarica(meta, oggi):
    id_, short, title, desc, urn = meta
    page = get(f"{BASE}/uri-res/N2Ls?{urn}!vig=").decode("utf-8", "replace")
    m = re.search(r"caricaAKN\?dataGU=(\d{8})&(?:amp;)?codiceRedaz=([0-9A-Z]+)", page)
    if not m:
        m2 = re.search(r"dataPubblicazioneGazzetta=(\d{4}-\d{2}-\d{2})&(?:amp;)?atto\.codiceRedazionale=([0-9A-Z]+)", page)
        if not m2:
            raise RuntimeError("estremi dell'atto non trovati nella pagina Normattiva")
        data_gu, cod = m2.group(1).replace("-", ""), m2.group(2)
    else:
        data_gu, cod = m.group(1), m.group(2)
    xml = get(f"{BASE}/do/atto/caricaAKN?dataGU={data_gu}&codiceRedaz={cod}&dataVigenza={oggi}")
    if not xml.lstrip().startswith(b"<"):
        raise RuntimeError("l'esportazione Akoma Ntoso non ha restituito XML")
    arts = parse_akn(xml)
    if not arts:
        raise RuntimeError("nessun articolo trovato nell'XML")
    url = f"{BASE}/uri-res/N2Ls?{urn}"
    doc = {"id": id_, "title": title, "art": arts}
    with open(os.path.join(OUT, id_ + ".json"), "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    agg = f"Testo vigente al {oggi[6:]}/{oggi[4:6]}/{oggi[:4]} (fonte: Normattiva)"
    return {"id": id_, "short": short, "title": title, "desc": desc, "url": url, "agg": agg, "n": len(arts)}

def main():
    os.makedirs(OUT, exist_ok=True)
    oggi = datetime.date.today().strftime("%Y%m%d")
    scelte = set(sys.argv[1:])
    idx_path = os.path.join(OUT, "index.json")
    old = {}
    if os.path.exists(idx_path):
        old = {n["id"]: n for n in json.load(open(idx_path, encoding="utf-8"))["norme"]}
    risultati, errori = [], []
    for meta in NORME:
        if scelte and meta[0] not in scelte:
            if meta[0] in old: risultati.append(old[meta[0]])
            continue
        try:
            r = scarica(meta, oggi)
            risultati.append(r)
            print(f"OK  {meta[1]:<18} {r['n']} articoli")
        except Exception as e:
            errori.append(meta[1]); print(f"ERR {meta[1]:<18} {e}")
            if meta[0] in old: risultati.append(old[meta[0]])
    with open(idx_path, "w", encoding="utf-8") as f:
        json.dump({"norme": risultati}, f, ensure_ascii=False, indent=1)
    if errori:
        sys.exit("Errori su: " + ", ".join(errori))

if __name__ == "__main__":
    main()
