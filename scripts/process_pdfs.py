#!/usr/bin/env python3
"""
Clio PDF Importer
=================
Llegeix transcripcions PDF de sessions parlamentàries i les importa
automàticament a Clio usant Claude Opus 4.6.

INSTAL·LACIÓ:
    pip install -r scripts/requirements.txt

CONFIGURACIÓ:
    export ANTHROPIC_API_KEY="sk-ant-..."
    export CLIO_COOKIE="<valor del cookie authjs.session-token>"

ÚS:
    # Processa tots els PDFs d'un directori
    python scripts/process_pdfs.py --pdf-dir ./transcripcions/

    # Prova sense importar res (veure que extrauria)
    python scripts/process_pdfs.py --pdf-dir ./transcripcions/ --dry-run

    # Extreu també el text complet de les intervencions
    python scripts/process_pdfs.py --pdf-dir ./transcripcions/ --full-text

    # Especifica cookie manualment
    python scripts/process_pdfs.py --pdf-dir ./transcripcions/ --cookie "eyJhbGc..."

COM OBTENIR EL COOKIE DE SESSIÓ:
    1. Obre Clio al navegador i inicia sessió com a Admin
    2. Prem F12 → pestanya "Application" → "Cookies" → "http://localhost:3000"
    3. Cerca la cookie "authjs.session-token" i copia el seu valor

NOTES:
    - El script guarda les extraccions en fitxers .extracted.json al costat dels PDFs.
      Si ja existeix, salta la crida a Claude (estalvia diners i temps).
    - Processa PDFs de fins a ~30 MB / ~100 pàgines per petició.
    - Preu estimat: ~0.10-0.50 € per PDF (depenent de la longitud).
"""

import os
import sys
import re
import json
import time
import argparse
import io
from pathlib import Path
from typing import Optional, List

import requests

try:
    import anthropic
    from pydantic import BaseModel, Field
except ImportError:
    print("❌  Falta instal·lar dependències:")
    print("    pip install -r scripts/requirements.txt")
    sys.exit(1)


# ===========================================================================
# Models de dades (Pydantic)
# ===========================================================================

class SessioExtreta(BaseModel):
    tipusSessio: str = "PLE"
    comissio: Optional[str] = None
    data: str = ""                     # AAAA-MM-DD
    hora: Optional[str] = None         # HH:MM
    tipusPle: Optional[str] = None     # ORDINARI | EXTRAORDINARI | INVESTIDURA | ...
    numero: Optional[str] = None       # "47/2026"
    descripcio: Optional[str] = None


class IntervencioExtreta(BaseModel):
    ordre: int = 0
    politic: str = ""
    grup: Optional[str] = None
    tipusIntervencio: str = "DEBAT_GENERAL"
    resum: Optional[str] = None
    textComplet: Optional[str] = None   # Només amb --full-text
    temesPrincipals: Optional[str] = None  # "tema1,tema2,tema3"
    tags: Optional[str] = None             # "paraula1,paraula2"
    votacio: Optional[str] = None
    tonalitat: Optional[str] = None
    compareixent: Optional[str] = None
    entitat: Optional[str] = None


class TranscripcioExtreta(BaseModel):
    sessio: SessioExtreta
    intervencions: List[IntervencioExtreta] = []


# ===========================================================================
# Prompt d'extracció
# ===========================================================================

def build_prompt(full_text: bool) -> str:
    text_field = (
        '"textComplet": "Text literal íntegre de la intervenció tal com apareix a la transcripció",'
        if full_text else
        '"textComplet": null,'
    )

    return f"""Ets un expert en transcripcions parlamentàries del Parlament de Catalunya.

Analitza aquest document (transcripció literal d'una sessió parlamentària) i extreu TOTA la informació estructurada.

Retorna EXCLUSIVAMENT un objecte JSON vàlid (sense markdown, sense cap text addicional) amb aquesta estructura:

{{
  "sessio": {{
    "tipusSessio": "PLE" o "COMISSIO",
    "comissio": "Nom complet de la comissió (null si és un Ple)",
    "data": "AAAA-MM-DD",
    "hora": "HH:MM (null si no consta)",
    "tipusPle": "ORDINARI|EXTRAORDINARI|INVESTIDURA|MONOGRAFIC|CONTROL (null si no és Ple o no consta)",
    "numero": "Número de sessió, ex: '47/2026' (null si no consta)",
    "descripcio": "Títol o tema principal de la sessió"
  }},
  "intervencions": [
    {{
      "ordre": 1,
      "politic": "Nom complet (nom i cognoms) del diputat/a, president/a o compareixent",
      "grup": "Grup parlamentari o formació política (null si no consta)",
      "tipusIntervencio": "un dels valors de la llista de sota",
      "resum": "Resum de 3-5 frases clares del contingut principal de la intervenció",
      {text_field}
      "temesPrincipals": "tema1,tema2,tema3 (els 2-5 temes principals, separats per comes)",
      "tags": "paraula1,paraula2 (paraules clau addicionals, separades per comes)",
      "votacio": "APROVAT|REBUTJAT|ABSTENCIO|SENSE_VOTACIO|NO_HI_EREM (null si no hi ha votació)",
      "tonalitat": "CRITICA|PROPOSITIVA|INFORMATIVA|NEUTRAL",
      "compareixent": "Nom del compareixent extern si és una compareixença, sinó null",
      "entitat": "Entitat o càrrec del compareixent, sinó null"
    }}
  ]
}}

VALORS VÀLIDS per a tipusIntervencio:
  PREGUNTA_PRESIDENT      → Diputat/a pregunta al President de la Generalitat
  RESPOSTA_PRESIDENT      → President de la Generalitat respon
  PREGUNTA_GOVERN         → Diputat/a pregunta a un/a conseller/a del Govern
  RESPOSTA_GOVERN         → Conseller/a respon
  DEFENSA_PROPOSICIO      → Defensa d'una proposició de llei o moció
  DEFENSA_CRITICA         → Grup critica una proposició de llei
  POSICIONAMENT           → Grup parlamentari es posiciona sobre un tema
  COMPAREIXENCA_EXPOSICIO → Compareixent extern fa la seva exposició inicial
  DIPUTAT_PREGUNTA        → Diputat/a fa preguntes al compareixent
  COMPAREIXENT_RESPOSTA   → Compareixent respon preguntes dels diputats
  SESSIO_INFORMATIVA      → Sessió informativa general
  PROPOSTA_RESOLUCIO      → Proposta de resolució formal
  SOL_LICITUD             → Sol·licitud formal
  DEBAT_GENERAL           → Debat de caràcter general

REGLES IMPORTANTS:
  • Inclou TOTES les intervencions en ordre cronològic (no en saltes cap)
  • Assigna un 'ordre' correllatiu a cada intervenció (1, 2, 3...)
  • temesPrincipals i tags: paraules o frases curtes separades per comes, sense espais extra
  • Si no pots determinar un valor usa null (mai cadena buida "")
  • El JSON ha de ser sintàcticament correcte i complet
  • No truncis el JSON encara que sigui molt llarg
"""


# ===========================================================================
# Claude API
# ===========================================================================

def upload_pdf(client: anthropic.Anthropic, path: Path) -> str:
    """Puja el PDF a la Files API i retorna el file_id."""
    mb = path.stat().st_size / 1024 / 1024
    if mb > 30:
        print(f"  ⚠️  Fitxer gran ({mb:.1f} MB). El límit de la Files API és ~32 MB.")
    print(f"  📤 Pujant a Files API ({mb:.1f} MB)...", end="", flush=True)
    with open(path, "rb") as f:
        res = client.beta.files.upload(
            file=(path.name, f, "application/pdf"),
        )
    print(f" ✓  [{res.id}]")
    return res.id


def extract_transcript(
    client: anthropic.Anthropic,
    file_id: str,
    full_text: bool,
) -> TranscripcioExtreta:
    """Crida Claude per extreure dades estructurades del PDF."""
    prompt = build_prompt(full_text)
    print(f"  🤖 Analitzant amb Claude Opus 4.6", end="", flush=True)

    accumulated = ""
    with client.messages.stream(
        model="claude-opus-4-6",
        max_tokens=32000,
        thinking={"type": "adaptive"},
        messages=[{
            "role": "user",
            "content": [
                {
                    "type": "document",
                    "source": {"type": "file", "file_id": file_id},
                },
                {
                    "type": "text",
                    "text": prompt,
                },
            ],
        }],
        betas=["files-api-2025-04-14"],
    ) as stream:
        for chunk in stream.text_stream:
            accumulated += chunk
            # Print a dot every ~500 chars to show progress
            if len(accumulated) % 500 < len(chunk):
                print(".", end="", flush=True)
        final = stream.get_final_message()

    # Extract the text block (thinking blocks come first, skip them)
    response_text = next(
        (b.text for b in final.content if b.type == "text"),
        accumulated,
    )
    tokens_out = final.usage.output_tokens if final.usage else "?"
    print(f" [{tokens_out} tokens, {len(response_text):,} cars]")

    # Strip potential markdown fences
    clean = response_text.strip()
    clean = re.sub(r"^```(?:json)?\s*", "", clean)
    clean = re.sub(r"\s*```$", "", clean)

    try:
        raw = json.loads(clean)
        return TranscripcioExtreta(**raw)
    except json.JSONDecodeError as e:
        # Save raw response for debugging
        raise ValueError(
            f"Claude ha retornat JSON invàlid: {e}\n"
            f"Primers 800 caràcters:\n{response_text[:800]}"
        )
    except Exception as e:
        raise ValueError(f"Error parsejant l'estructura extreta: {e}")


def delete_file(client: anthropic.Anthropic, file_id: str):
    """Elimina el fitxer de la Files API (best-effort)."""
    try:
        client.beta.files.delete(file_id)
    except Exception:
        pass


# ===========================================================================
# Clio API
# ===========================================================================

class ClioAPI:
    def __init__(self, base_url: str, cookie: str):
        self.url = base_url.rstrip("/")
        self.s = requests.Session()
        # Send cookie directly in header — avoids domain/path/secure issues
        self.s.headers["Cookie"] = f"authjs.session-token={cookie}"

    def test_auth(self) -> bool:
        """Comprova si l'autenticació funciona."""
        try:
            res = self.s.get(f"{self.url}/api/auth/session", timeout=10)
            if res.status_code == 200:
                data = res.json()
                user = data.get("user", {})
                if user:
                    print(f"  Usuari: {user.get('name')} ({user.get('role')})")
                    return user.get("role") == "ADMIN"
        except requests.RequestException:
            pass
        return False

    def _post_json_import(self, endpoint: str, records: list) -> dict:
        """Envia una llista de registres com a fitxer JSON a un endpoint d'importació."""
        content = json.dumps(records, ensure_ascii=False, indent=2).encode("utf-8")
        res = self.s.post(
            f"{self.url}{endpoint}",
            files={"file": ("data.json", io.BytesIO(content), "application/json")},
            timeout=60,
        )
        try:
            return res.json()
        except Exception:
            res.raise_for_status()
            return {}

    def import_session(self, sessio: SessioExtreta) -> dict:
        data = [sessio.model_dump(exclude_none=True)]
        return self._post_json_import("/api/import/sessions", data)

    def import_interventions(
        self,
        intervencions: List[IntervencioExtreta],
        sessio_data: str,
        sessio_comissio: Optional[str],
    ) -> dict:
        records = []
        for iv in intervencions:
            rec = iv.model_dump(exclude_none=True)
            rec["data"] = sessio_data          # Data de la intervenció = data de la sessió
            rec["sessioData"] = sessio_data    # Per vincular a la sessió
            if sessio_comissio:
                rec["comissio"] = sessio_comissio
            records.append(rec)
        return self._post_json_import("/api/import/intervencions", records)


# ===========================================================================
# Processat d'un PDF
# ===========================================================================

def process_one(
    pdf_path: Path,
    client: anthropic.Anthropic,
    clio: Optional[ClioAPI],
    dry_run: bool,
    full_text: bool,
    keep_files: bool,
) -> dict:
    result = {
        "file": pdf_path.name,
        "status": "ok",
        "sessio_created": False,
        "intervencions_created": 0,
        "errors": [],
    }

    cache_path = pdf_path.with_suffix(".extracted.json")
    file_id = None

    try:
        # ----- Pas 1: Extreure (o carregar de cache) -----
        if cache_path.exists():
            print(f"  💾 Cache trobat → carregant {cache_path.name}")
            with open(cache_path, encoding="utf-8") as f:
                raw = json.load(f)
            extracted = TranscripcioExtreta(**raw)
        else:
            file_id = upload_pdf(client, pdf_path)
            extracted = extract_transcript(client, file_id, full_text)
            # Guarda a disc per reutilitzar
            with open(cache_path, "w", encoding="utf-8") as f:
                json.dump(extracted.model_dump(), f, ensure_ascii=False, indent=2)
            print(f"  💾 Extracció guardada → {cache_path.name}")

        sessio = extracted.sessio
        intervencions = extracted.intervencions

        tipo = sessio.tipusSessio
        com = f" · {sessio.comissio}" if sessio.comissio else ""
        print(f"  📋 {tipo}{com} — {sessio.data} — {len(intervencions)} intervencions")

        if not sessio.data:
            raise ValueError("No s'ha pogut extreure la data de la sessió del PDF.")

        # ----- Pas 2: Dry-run -----
        if dry_run:
            print(f"  🔍 [DRY RUN] Vista prèvia de les primeres 3 intervencions:")
            for iv in intervencions[:3]:
                print(f"       {iv.ordre}. {iv.politic} ({iv.grup}) → {iv.tipusIntervencio}")
                if iv.resum:
                    print(f"          {iv.resum[:120]}...")
            if len(intervencions) > 3:
                print(f"       ... i {len(intervencions) - 3} més")
            return result

        # ----- Pas 3: Importar sessió -----
        sess_res = clio.import_session(sessio)
        if sess_res.get("created", 0) > 0:
            result["sessio_created"] = True
            print(f"  ✅ Sessió importada")
        else:
            errs = sess_res.get("errors", [])
            msg = errs[0]["message"] if errs else "Error desconegut"
            print(f"  ⚠️  Sessió no creada: {msg}")
            result["errors"].append(f"Sessió: {msg}")

        # ----- Pas 4: Importar intervencions (en lots de 50) -----
        BATCH = 50
        total_iv = len(intervencions)
        for i in range(0, total_iv, BATCH):
            batch = intervencions[i : i + BATCH]
            iv_res = clio.import_interventions(batch, sessio.data, sessio.comissio)
            created = iv_res.get("created", 0)
            result["intervencions_created"] += created
            for err in iv_res.get("errors", []):
                result["errors"].append(
                    f"Intervenció fila {err['row']}: {err['message']}"
                )

        n = result["intervencions_created"]
        errs = len(result["errors"])
        print(
            f"  ✅ {n}/{total_iv} intervencions importades"
            + (f" · ⚠️  {errs} errors" if errs else "")
        )

    except ValueError as e:
        result["status"] = "error"
        result["errors"].append(str(e))
        print(f"  ❌ {e}")
    except requests.HTTPError as e:
        result["status"] = "error"
        body = e.response.text[:300] if e.response else ""
        msg = f"HTTP {e.response.status_code}: {body}"
        result["errors"].append(msg)
        print(f"  ❌ {msg}")
    except Exception as e:
        result["status"] = "error"
        result["errors"].append(str(e))
        print(f"  ❌ {e}")
    finally:
        if file_id and not keep_files:
            delete_file(client, file_id)

    return result


# ===========================================================================
# Main
# ===========================================================================

def main():
    parser = argparse.ArgumentParser(
        description="Importa PDFs de sessions parlamentàries a Clio",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("--pdf-dir", required=True,
                        help="Directori amb els fitxers PDF")
    parser.add_argument("--clio-url", default="http://localhost:3000",
                        help="URL base de Clio (default: http://localhost:3000)")
    parser.add_argument("--cookie", default=os.getenv("CLIO_COOKIE"),
                        help="Valor del cookie 'authjs.session-token' (o CLIO_COOKIE env)")
    parser.add_argument("--dry-run", action="store_true",
                        help="Extreu les dades però NO importa res a Clio")
    parser.add_argument("--full-text", action="store_true",
                        help="Extreu el text complet de cada intervenció (més lent i car)")
    parser.add_argument("--keep-files", action="store_true",
                        help="No elimina els fitxers pujats a la Files API de Claude")
    parser.add_argument("--pattern", default="*.pdf",
                        help="Patró glob per filtrar PDFs (default: *.pdf)")
    parser.add_argument("--no-cache", action="store_true",
                        help="Ignora els fitxers .extracted.json i torna a processar")
    args = parser.parse_args()

    # --- Validar directori ---
    pdf_dir = Path(args.pdf_dir)
    if not pdf_dir.is_dir():
        print(f"❌  Directori no trobat: {pdf_dir}")
        sys.exit(1)

    pdf_files = sorted(pdf_dir.glob(args.pattern))
    if not pdf_files:
        print(f"❌  Cap fitxer PDF trobat a: {pdf_dir}")
        sys.exit(1)

    # --- Netejar cache si s'ha demanat ---
    if args.no_cache:
        for pdf in pdf_files:
            c = pdf.with_suffix(".extracted.json")
            if c.exists():
                c.unlink()
                print(f"  🗑️  Cache eliminat: {c.name}")

    # --- Validar API key ---
    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        print("❌  Falta la variable d'entorn ANTHROPIC_API_KEY")
        print("    export ANTHROPIC_API_KEY='sk-ant-...'")
        sys.exit(1)

    claude = anthropic.Anthropic(api_key=api_key)

    # --- Validar Clio ---
    clio = None
    if not args.dry_run:
        if not args.cookie:
            print("❌  Falta el cookie de sessió de Clio.")
            print("    Afegeix --cookie <valor> o exporta CLIO_COOKIE=<valor>")
            print()
            print("    Com obtenir-lo:")
            print("      1. Obre Clio al navegador com a Admin")
            print("      2. F12 → Application → Cookies → http://localhost:3000")
            print("      3. Copia el valor de 'authjs.session-token'")
            sys.exit(1)

        clio = ClioAPI(args.clio_url, args.cookie)
        print(f"🔌  Verificant autenticació a {args.clio_url}...")
        if not clio.test_auth():
            print("❌  No s'ha pogut autenticar a Clio.")
            print("    Comprova que el cookie és correcte i que l'usuari té rol ADMIN.")
            sys.exit(1)
        print("✅  Autenticat correctament\n")

    # --- Processar ---
    n = len(pdf_files)
    mode = "[DRY RUN] " if args.dry_run else ""
    txt = "[+ TEXT COMPLET] " if args.full_text else ""
    print(f"📂  {mode}{txt}{n} PDF{'s' if n > 1 else ''} trobat{'s' if n > 1 else ''} a: {pdf_dir}\n")

    results = []
    for i, pdf in enumerate(pdf_files, 1):
        print(f"[{i}/{n}] {pdf.name}")
        r = process_one(pdf, claude, clio, args.dry_run, args.full_text, args.keep_files)
        results.append(r)
        print()
        # Small delay to respect API rate limits between PDFs
        if i < n:
            time.sleep(1)

    # --- Resum final ---
    ok = [r for r in results if r["status"] == "ok"]
    err = [r for r in results if r["status"] == "error"]
    total_iv = sum(r.get("intervencions_created", 0) for r in results)
    total_sess = sum(1 for r in results if r.get("sessio_created"))

    print("=" * 60)
    print("RESUM FINAL")
    print("=" * 60)
    print(f"  PDFs processats : {len(results)}")
    print(f"  Correctes       : {len(ok)}")
    print(f"  Errors          : {len(err)}")
    if not args.dry_run:
        print(f"  Sessions creades       : {total_sess}")
        print(f"  Intervencions creades  : {total_iv}")

    if err:
        print("\nFITXERS AMB ERROR:")
        for r in err:
            print(f"  ✗ {r['file']}")
            for e in r["errors"]:
                print(f"      → {e}")

    if len(ok) == len(results):
        print("\n🎉  Tot correcte!")
    elif len(ok) > 0:
        print(f"\n⚠️   {len(ok)}/{len(results)} PDFs processats correctament.")
    else:
        print("\n❌  Cap PDF processat correctament.")
        sys.exit(1)


if __name__ == "__main__":
    main()
