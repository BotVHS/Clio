"""
Servei local de GPU per a Clio (PC amb RTX 2060): substitueix l'endpoint de
transcripció de RunPod i fa de porta d'entrada a l'Ollama local.

  POST /v2/{endpoint}/run              → { id, status }            (mateix contracte que RunPod)
  GET  /v2/{endpoint}/status/{jobId}   → { id, status, output?, error?, delayTime?, executionTime? }
  POST /v2/{endpoint}/cancel/{jobId}
  GET  /v2/{endpoint}/health
  *    /ollama/{camí}                  → proxy a Ollama (OLLAMA_URL)
  GET  /estat                          → GPU, cua, feina en curs i models (per a Admin → Sistema de Clio)
  GET  /salut                          → viu? (sense clau)

Dos tipus d'endpoint amb el contracte de RunPod:
  - transcripció (SERVEI_ENDPOINTS, "local-plens"): el de runpod/plens-worker.
  - LLM (SERVEI_LLM_ENDPOINT, "local-llm"): el de runpod/decrets-llm ({ messages,
    max_tokens, … } → { content, reasoning, usage, model, max_model_len }), servit
    per Ollama amb SERVEI_LLM_MODEL. No passa per la cua de transcripcions i no es
    desa a disc (pot dur contingut sensible).

Seguretat: totes les rutes, excepte /salut, demanen `Authorization: Bearer
<SERVEI_API_KEY>` (Clio l'envia: SERVEI_LOCAL_API_KEY / OLLAMA_API_KEY) i,
opcionalment, si SERVEI_IPS_PERMESES té valor, només s'accepten aquestes IPs o
xarxes (per defecte, totes). Els intents fallits es registren i una IP amb massa
errors queda bloquejada uns minuts. Pensat per publicar-se amb un túnel de
Cloudflare (HTTPS): la IP real es pren de CF-Connecting-IP.

GPU (6 GB): les transcripcions van d'una en una, cadascuna en un procés propi
(transcriu.py). Abans de començar se'n reserva la GPU: s'espera que acabin les
peticions a Ollama en curs, es descarreguen els models d'Ollama i, mentre dura
la transcripció, les peticions noves a Ollama es fan amb CPU (`num_gpu: 0`).

Les feines es desen a SERVEI_DATA_DIR/feines: si el servei es reinicia, les que
estaven a la cua o a mitges es tornen a començar (l'enllaç de l'àudio dura 24 h).

Configuració: servei.env al costat d'aquest fitxer (vegeu servei.env.example).
"""

import hmac
import ipaddress
import json
import logging
import os
import subprocess
import sys
import threading
import time
import uuid
from collections import deque
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

AQUI = Path(__file__).resolve().parent


def _carrega_env(path: Path):
    if not path.exists():
        return
    for linia in path.read_text(encoding="utf-8").splitlines():
        linia = linia.strip()
        if not linia or linia.startswith("#") or "=" not in linia:
            continue
        k, v = linia.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


# servei.env al costat del codi o a la carpeta de sobre (instal·lació: <arrel>\app + <arrel>\servei.env)
_carrega_env(Path(os.environ.get("SERVEI_ENV") or next((p for p in (AQUI / "servei.env", AQUI.parent / "servei.env") if p.exists()), AQUI / "servei.env")))

API_KEY = os.environ.get("SERVEI_API_KEY", "").strip()
IPS_PERMESES = [ipaddress.ip_network(x.strip(), strict=False) for x in (os.environ.get("SERVEI_IPS_PERMESES") or "").split(",") if x.strip()]
MAX_FALLADES = 10  # claus incorrectes per IP abans del bloqueig
BLOQUEIG_S = 15 * 60
ENDPOINTS_TRANSCRIPCIO = {e.strip() for e in (os.environ.get("SERVEI_ENDPOINTS") or "local-plens").split(",") if e.strip()}
LLM_ENDPOINT = (os.environ.get("SERVEI_LLM_ENDPOINT") or "local-llm").strip()
LLM_MODEL = (os.environ.get("SERVEI_LLM_MODEL") or "qwen3.5:35b-a3b").strip()
ENDPOINTS = ENDPOINTS_TRANSCRIPCIO | {LLM_ENDPOINT}
VERSIO = "1.0"
DATA_DIR = Path(os.environ.get("SERVEI_DATA_DIR") or AQUI / "dades")
OLLAMA_URL = (os.environ.get("OLLAMA_URL") or "http://127.0.0.1:11434").rstrip("/")
# Context per defecte de les peticions que no el fixen (l'Ollama d'aquest PC en té 262144: massa memòria)
OLLAMA_NUM_CTX = int(os.environ.get("OLLAMA_NUM_CTX") or "32768")
GPU_ESPERA_S = int(os.environ.get("SERVEI_GPU_ESPERA_MIN") or "15") * 60
TIMEOUT_DEFECTE_MS = int(os.environ.get("SERVEI_TIMEOUT_MIN") or "240") * 60_000
RETENCIO_DEFECTE_MS = 7 * 24 * 3600_000
PYTHON = sys.executable

if len(API_KEY) < 32:
    raise SystemExit("SERVEI_API_KEY ha de tenir com a mínim 32 caràcters (servei.env)")

FEINES_DIR = DATA_DIR / "feines"
FEINES_DIR.mkdir(parents=True, exist_ok=True)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("servei")

ACTIUS = ("IN_QUEUE", "IN_PROGRESS")

# ─── Estat compartit (fil de transcripció ↔ servidor) ────────────────────────

lock = threading.Lock()
feines: dict[str, dict] = {}
cua: deque[str] = deque()
hi_ha_feina = threading.Event()
processos: dict[str, subprocess.Popen] = {}

gpu_reservada = False  # True mentre hi ha una transcripció: Ollama va amb CPU
peticions_gpu = 0  # peticions a Ollama en curs que poden fer servir la GPU


def _ara_ms() -> int:
    return int(time.time() * 1000)


def _desa(f: dict):
    if f["endpoint"] == LLM_ENDPOINT:  # només en memòria
        return
    tmp = FEINES_DIR / f"{f['id']}.json.tmp"
    tmp.write_text(json.dumps(f, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, FEINES_DIR / f"{f['id']}.json")


def _carrega_feines():
    for p in sorted(FEINES_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime):
        try:
            f = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        if _ara_ms() > f.get("expira", 0):
            p.unlink(missing_ok=True)
            continue
        if f.get("endpoint") not in ENDPOINTS_TRANSCRIPCIO:
            p.unlink(missing_ok=True)
            continue
        if f["status"] in ACTIUS:
            f["status"] = "IN_QUEUE"
            f["output"] = None
            f.pop("inici", None)
            cua.append(f["id"])
        feines[f["id"]] = f
    if cua:
        log.info("Es reprenen %d feines pendents", len(cua))
        hi_ha_feina.set()


def _neteja():
    ara = _ara_ms()
    with lock:
        for id_ in [i for i, f in feines.items() if f["status"] not in ACTIUS and ara > f.get("expira", 0)]:
            feines.pop(id_, None)
            (FEINES_DIR / f"{id_}.json").unlink(missing_ok=True)


# ─── GPU: Ollama ↔ transcripció ──────────────────────────────────────────────


def _reserva_gpu():
    """Les noves peticions a Ollama passen a CPU; s'espera que acabin les que usen la GPU i es buida Ollama."""
    global gpu_reservada
    with lock:
        gpu_reservada = True
    limit = time.time() + GPU_ESPERA_S
    while time.time() < limit:
        with lock:
            if peticions_gpu == 0:
                break
        time.sleep(1)
    try:
        with httpx.Client(timeout=60) as c:
            for m in c.get(f"{OLLAMA_URL}/api/ps").json().get("models") or []:
                if m.get("size_vram"):
                    c.post(f"{OLLAMA_URL}/api/generate", json={"model": m["name"], "keep_alive": 0})
                    log.info("Ollama: descarregat %s de la GPU", m["name"])
    except Exception as e:  # Ollama aturat: no impedeix la transcripció
        log.warning("No s'ha pogut buidar Ollama: %s", e)


def _allibera_gpu():
    global gpu_reservada
    with lock:
        gpu_reservada = False


# ─── Fil de transcripció ─────────────────────────────────────────────────────


def _executa(f: dict):
    id_ = f["id"]
    dir_ = DATA_DIR / "treball" / id_
    dir_.mkdir(parents=True, exist_ok=True)
    entrada, sortida, errlog = dir_ / "entrada.json", dir_ / "sortida.json", dir_ / "stderr.log"
    entrada.write_text(json.dumps(f["input"], ensure_ascii=False), encoding="utf-8")

    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
    with open(errlog, "w", encoding="utf-8") as err:
        proc = subprocess.Popen(
            [PYTHON, "-u", str(AQUI / "transcriu.py"), str(entrada), str(sortida)],
            # Sense consola (pythonw), el fill no pot heretar l'entrada estàndard: es queda penjat
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=err,
            env=env,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        with lock:
            processos[id_] = proc
        limit = time.time() + f["timeout_ms"] / 1000
        vigilant = threading.Thread(target=_vigila_temps, args=(id_, proc, limit), daemon=True)
        vigilant.start()
        for linia in proc.stdout:
            try:
                p = json.loads(linia)
            except ValueError:
                continue
            if isinstance(p, dict) and "progres" in p:
                with lock:
                    f["output"] = p
        proc.wait()
    with lock:
        processos.pop(id_, None)
        if f["status"] != "IN_PROGRESS":  # cancel·lada o temps esgotat
            return
        f["executionTime"] = _ara_ms() - f["inici"]
        out = None
        if sortida.exists():
            try:
                out = json.loads(sortida.read_text(encoding="utf-8"))
            except ValueError:
                out = None
        if proc.returncode == 0 and isinstance(out, dict) and "error" not in out:
            f["status"], f["output"] = "COMPLETED", out
        else:
            cua_err = errlog.read_text(encoding="utf-8", errors="replace")[-1500:] if errlog.exists() else ""
            f["status"], f["output"] = "FAILED", None
            f["error"] = (out or {}).get("error") if isinstance(out, dict) else None
            f["error"] = f["error"] or f"El procés de transcripció ha acabat amb el codi {proc.returncode}: {cua_err}"
    if f["status"] == "COMPLETED":
        for p in dir_.iterdir():
            p.unlink(missing_ok=True)
        dir_.rmdir()


def _vigila_temps(id_: str, proc: subprocess.Popen, limit: float):
    while proc.poll() is None:
        if time.time() > limit:
            with lock:
                f = feines.get(id_)
                if f and f["status"] == "IN_PROGRESS":
                    f["status"], f["error"] = "TIMED_OUT", "S'ha superat el temps màxim d'execució"
            proc.kill()
            return
        time.sleep(2)


def _crida_ollama_xat(f: dict, cos: dict) -> dict:
    """Xat amb streaming: si la feina es cancel·la, es tanca la connexió i Ollama para de generar."""
    parts, raona, final = [], [], {}
    with httpx.Client(timeout=httpx.Timeout(connect=10, read=900, write=60, pool=30)) as c:
        with c.stream("POST", f"{OLLAMA_URL}/api/chat", json=cos) as r:
            if r.status_code != 200:
                raise RuntimeError(f"Ollama HTTP {r.status_code}: {r.read().decode('utf-8', 'replace')[:300]}")
            for linia in r.iter_lines():
                if f["status"] != "IN_PROGRESS":
                    return {}
                if not linia.strip():
                    continue
                d = json.loads(linia)
                if d.get("error"):
                    raise RuntimeError(str(d["error"]))
                m = d.get("message") or {}
                parts.append(m.get("content") or "")
                raona.append(m.get("thinking") or "")
                if d.get("done"):
                    final = d
    return {"content": "".join(parts), "reasoning": "".join(raona) or None, "final": final}


def _executa_llm(f: dict):
    """Feina de l'endpoint LLM (contracte de runpod/decrets-llm) servida per Ollama."""
    global peticions_gpu
    inp = f["input"]
    with lock:
        if f["status"] != "IN_QUEUE":
            return
        f["status"], f["inici"] = "IN_PROGRESS", _ara_ms()
        f["delayTime"] = f["inici"] - f["creada"]
        reservada = gpu_reservada
        if not reservada:
            peticions_gpu += 1
    try:
        num_ctx = OLLAMA_NUM_CTX or 32768
        opcions = {"num_ctx": num_ctx, "num_predict": int(inp.get("max_tokens") or 4096)}
        for k in ("temperature", "top_p"):
            if inp.get(k) is not None:
                opcions[k] = inp[k]
        if reservada:
            opcions["num_gpu"] = 0
        model = str(inp.get("model") or LLM_MODEL)
        cos = {"model": model, "messages": inp.get("messages") or [], "stream": True, "options": opcions, "think": bool(inp.get("enable_thinking"))}
        if (inp.get("response_format") or {}).get("type") == "json_object":
            cos["format"] = "json"
        try:
            r = _crida_ollama_xat(f, cos)
        except RuntimeError as e:
            if "think" not in str(e).lower():
                raise
            cos.pop("think")  # model sense raonament
            r = _crida_ollama_xat(f, cos)
        with lock:
            if f["status"] == "IN_PROGRESS":
                fi = r["final"]
                f["status"] = "COMPLETED"
                f["output"] = {
                    "content": r["content"],
                    "reasoning": r["reasoning"],
                    "usage": {"prompt_tokens": fi.get("prompt_eval_count") or 0, "completion_tokens": fi.get("eval_count") or 0},
                    "model": model,
                    "max_model_len": num_ctx,
                }
    except Exception as e:
        log.warning("Feina LLM %s: %s", f["id"], e)
        with lock:
            if f["status"] == "IN_PROGRESS":
                f["status"], f["error"] = "FAILED", f"{type(e).__name__}: {e}"[:1000]
    finally:
        with lock:
            if not reservada:
                peticions_gpu -= 1
            f["executionTime"] = _ara_ms() - f["inici"]
            f["input"] = None  # el prompt no es guarda


def _bucle():
    while True:
        hi_ha_feina.wait()
        with lock:
            id_ = cua.popleft() if cua else None
            if not cua:
                hi_ha_feina.clear()
            f = feines.get(id_) if id_ else None
            if not f or f["status"] != "IN_QUEUE":
                continue
        _reserva_gpu()
        try:
            with lock:
                if f["status"] != "IN_QUEUE":  # cancel·lada mentre s'esperava la GPU
                    continue
                f["status"], f["inici"] = "IN_PROGRESS", _ara_ms()
                f["delayTime"] = f["inici"] - f["creada"]
                f["output"] = {"fase": "Preparant la GPU local", "progres": 0}
                _desa(f)
            log.info("Feina %s: comença", id_)
            try:
                _executa(f)
            except Exception as e:
                log.exception("Feina %s: error", id_)
                with lock:
                    if f["status"] == "IN_PROGRESS":
                        f["status"], f["error"] = "FAILED", f"Error intern del servei: {e}"
            log.info("Feina %s: %s", id_, f["status"])
            with lock:
                _desa(f)
        finally:
            _allibera_gpu()
            _neteja()


# ─── API ─────────────────────────────────────────────────────────────────────

app = FastAPI(title="Servei local de GPU per a Clio", docs_url=None, redoc_url=None)
ollama_client = httpx.AsyncClient(timeout=httpx.Timeout(connect=10, read=1800, write=300, pool=30))


@app.on_event("startup")
def _inici():
    _carrega_feines()
    threading.Thread(target=_bucle, daemon=True, name="transcripcio").start()
    log.info("Servei a punt. Endpoints: %s · Ollama: %s", ", ".join(sorted(ENDPOINTS)), OLLAMA_URL)


fallades: dict[str, list[float]] = {}  # IP → moments dels intents amb clau incorrecta


def _ip_permesa(ip: str) -> bool:
    if not IPS_PERMESES:
        return True
    try:
        adr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(adr in xarxa for xarxa in IPS_PERMESES)


def _ip_client(request: Request) -> str:
    """IP real: darrere el túnel de Cloudflare (cloudflared al mateix PC) la connexió ve de 127.0.0.1."""
    ip = request.client.host if request.client else ""
    if ip in ("127.0.0.1", "::1"):
        return request.headers.get("cf-connecting-ip", "").strip() or ip
    return ip


@app.middleware("http")
async def _auth(request: Request, call_next):
    ip = _ip_client(request)
    if not _ip_permesa(ip):
        log.warning("Connexió rebutjada d'una IP no permesa: %s", ip)
        return JSONResponse({"error": "IP no permesa"}, status_code=403)
    if request.url.path != "/salut":
        ara = time.time()
        recents = [t for t in fallades.get(ip, []) if ara - t < BLOQUEIG_S]
        if len(recents) >= MAX_FALLADES:
            return JSONResponse({"error": "Massa intents fallits: torna-ho a provar més tard"}, status_code=429)
        h = request.headers.get("authorization", "")
        if not hmac.compare_digest(h.removeprefix("Bearer ").strip().encode(), API_KEY.encode()):
            fallades[ip] = recents + [ara]
            log.warning("Clau incorrecta des de %s (%s %s)", ip, request.method, request.url.path)
            return JSONResponse({"error": "Clau incorrecta"}, status_code=401)
        fallades.pop(ip, None)
    return await call_next(request)


def _endpoint(endpoint: str):
    if endpoint not in ENDPOINTS:
        raise HTTPException(404, f"Endpoint desconegut: {endpoint}")


def _publica(f: dict) -> dict:
    r = {"id": f["id"], "status": f["status"]}
    for k in ("output", "error", "delayTime", "executionTime"):
        if f.get(k) is not None:
            r[k] = f[k]
    return r


@app.post("/v2/{endpoint}/run")
async def run(endpoint: str, request: Request):
    _endpoint(endpoint)
    cos = await request.json()
    inp = cos.get("input")
    if not isinstance(inp, dict):
        raise HTTPException(400, "Falta input")
    policy = cos.get("policy") or {}
    ara = _ara_ms()
    f = {
        "id": f"local-{uuid.uuid4().hex}",
        "endpoint": endpoint,
        "status": "IN_QUEUE",
        "input": inp,
        "creada": ara,
        "timeout_ms": int(policy.get("executionTimeout") or TIMEOUT_DEFECTE_MS),
        "expira": ara + int(policy.get("ttl") or RETENCIO_DEFECTE_MS),
    }
    with lock:
        feines[f["id"]] = f
        if endpoint == LLM_ENDPOINT:
            threading.Thread(target=_executa_llm, args=(f,), daemon=True).start()
        else:
            cua.append(f["id"])
            _desa(f)
            hi_ha_feina.set()
    if endpoint != LLM_ENDPOINT:
        log.info("Feina %s: a la cua (%s)", f["id"], inp.get("model") or "large-v3")
    return {"id": f["id"], "status": f["status"]}


@app.get("/v2/{endpoint}/status/{job_id}")
def status(endpoint: str, job_id: str):
    _endpoint(endpoint)
    with lock:
        f = feines.get(job_id)
        if not f or f["endpoint"] != endpoint:
            raise HTTPException(404, "Feina no trobada")
        return _publica(f)


@app.post("/v2/{endpoint}/cancel/{job_id}")
def cancel(endpoint: str, job_id: str):
    _endpoint(endpoint)
    with lock:
        f = feines.get(job_id)
        if not f or f["endpoint"] != endpoint:
            raise HTTPException(404, "Feina no trobada")
        if f["status"] in ACTIUS:
            f["status"] = "CANCELLED"
            _desa(f)
            proc = processos.get(job_id)
            if proc:
                proc.kill()
        return {"id": job_id, "status": f["status"]}


@app.get("/v2/{endpoint}/health")
def health(endpoint: str):
    _endpoint(endpoint)
    with lock:
        estats = [f["status"] for f in feines.values() if f["endpoint"] == endpoint]
        treballant = bool(processos)
    return {
        "jobs": {
            "completed": estats.count("COMPLETED"),
            "failed": estats.count("FAILED") + estats.count("TIMED_OUT"),
            "inProgress": estats.count("IN_PROGRESS"),
            "inQueue": estats.count("IN_QUEUE"),
            "retried": 0,
        },
        "workers": {"idle": 0 if treballant else 1, "initializing": 0, "ready": 1, "running": 1 if treballant else 0, "throttled": 0, "unhealthy": 0},
    }


@app.get("/salut")
def salut():
    return {"ok": True, "versio": VERSIO}


def _gpu() -> dict | None:
    try:
        sortida = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total,memory.used,utilization.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        ).stdout.strip().splitlines()[0]
        nom, total, usada, us = [x.strip() for x in sortida.split(",")]
        return {"nom": nom, "memoriaTotalMb": int(total), "memoriaUsadaMb": int(usada), "usPercent": int(us)}
    except Exception:
        return None


@app.get("/estat")
async def estat():
    with lock:
        actual = next((f for f in feines.values() if f["status"] == "IN_PROGRESS" and f["endpoint"] in ENDPOINTS_TRANSCRIPCIO), None)
        transcripcio = {
            "cua": len(cua),
            "enCurs": {"id": actual["id"], "fase": (actual.get("output") or {}).get("fase"), "progres": (actual.get("output") or {}).get("progres"), "iniciMs": actual.get("inici")} if actual else None,
            "completades": sum(1 for f in feines.values() if f["status"] == "COMPLETED" and f["endpoint"] in ENDPOINTS_TRANSCRIPCIO),
            "fallides": sum(1 for f in feines.values() if f["status"] in ("FAILED", "TIMED_OUT") and f["endpoint"] in ENDPOINTS_TRANSCRIPCIO),
        }
        llm_en_curs = sum(1 for f in feines.values() if f["status"] == "IN_PROGRESS" and f["endpoint"] == LLM_ENDPOINT)
        reservada = gpu_reservada
    ollama = {"ok": False, "carregats": [], "installats": []}
    try:
        tags, ps = await ollama_client.get(f"{OLLAMA_URL}/api/tags", timeout=5), await ollama_client.get(f"{OLLAMA_URL}/api/ps", timeout=5)
        ollama = {
            "ok": True,
            "installats": sorted(m["name"] for m in tags.json().get("models") or [] if not m["name"].endswith("cloud")),
            "carregats": [{"nom": m["name"], "gpu": bool(m.get("size_vram"))} for m in ps.json().get("models") or []],
        }
    except Exception:
        pass
    return {
        "versio": VERSIO,
        "gpu": _gpu(),
        "gpuReservadaPerTranscripcio": reservada,
        "transcripcio": {**transcripcio, "endpoints": sorted(ENDPOINTS_TRANSCRIPCIO), "diaritzacio": bool(os.environ.get("HF_TOKEN"))},
        "llm": {"endpoint": LLM_ENDPOINT, "model": LLM_MODEL, "context": OLLAMA_NUM_CTX or 32768, "enCurs": llm_en_curs, "modelInstallat": LLM_MODEL in ollama["installats"]},
        "ollama": ollama,
    }


# ─── Proxy a Ollama ──────────────────────────────────────────────────────────

RUTES_MODEL = {"api/generate", "api/chat", "api/embed", "api/embeddings"}


@app.api_route("/ollama/{cami:path}", methods=["GET", "POST", "DELETE", "HEAD"])
async def ollama(cami: str, request: Request):
    global peticions_gpu
    cos = await request.body()
    usa_gpu = False
    if request.method == "POST" and cami in RUTES_MODEL and cos:
        with lock:
            reservada = gpu_reservada
            if not reservada:
                peticions_gpu += 1
                usa_gpu = True
        try:
            dades = json.loads(cos)
            opcions = dades.setdefault("options", {})
            if reservada:
                opcions["num_gpu"] = 0
            if OLLAMA_NUM_CTX and cami in ("api/generate", "api/chat"):
                opcions.setdefault("num_ctx", OLLAMA_NUM_CTX)
            cos = json.dumps(dades).encode()
        except (ValueError, AttributeError):
            pass

    def _allibera():
        global peticions_gpu
        if usa_gpu:
            with lock:
                peticions_gpu -= 1

    capcaleres = {k: v for k, v in request.headers.items() if k.lower() in ("content-type", "accept")}
    try:
        req = ollama_client.build_request(request.method, f"{OLLAMA_URL}/{cami}", params=request.query_params, content=cos, headers=capcaleres)
        resp = await ollama_client.send(req, stream=True)
    except httpx.HTTPError as e:
        _allibera()
        return JSONResponse({"error": f"Ollama no respon: {e}"}, status_code=502)

    async def _cos():
        try:
            async for tros in resp.aiter_raw():
                yield tros
        finally:
            await resp.aclose()
            _allibera()

    return StreamingResponse(_cos(), status_code=resp.status_code, media_type=resp.headers.get("content-type"))


if __name__ == "__main__":
    import uvicorn

    if sys.stdout is None:  # pythonw (tasca programada sense finestra): registre a fitxer
        sortida = open(DATA_DIR / "servei.log", "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = sortida
        logging.getLogger().handlers[0].setStream(sortida)

    uvicorn.run(app, host=os.environ.get("SERVEI_HOST") or "0.0.0.0", port=int(os.environ.get("SERVEI_PORT") or "47831"), log_level="info")
