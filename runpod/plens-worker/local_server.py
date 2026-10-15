"""
Servidor local del worker de plens (PC propi amb GPU NVIDIA, p. ex. una RTX 2060).

Exposa la mateixa API que RunPod Serverless perquè Clio el faci servir igual
(lib/runpod.ts), normalment publicat amb un Cloudflare Tunnel:

    POST /run                {"input": {...}, "policy": {"executionTimeout": ms, "ttl": ms}} → {"id", "status"}
    GET  /status/{id}        → {"id", "status", "output"?, "error"?}
    POST /cancel/{id}        → {"id", "status"}
    GET  /health             → {"jobs": {...}, "workers": {...}, "gpu": "..."}

Totes les peticions necessiten `Authorization: Bearer <LOCAL_WORKER_TOKEN>`.

Una sola feina alhora (una GPU domèstica no en pot fer dues): les altres
esperen a la cua (IN_QUEUE). La feina s'executa en un procés fill que manté els
models carregats entre feines; cancel·lar la feina en curs (o superar el temps
màxim) mata el procés fill i se n'arrenca un de nou.

Variables d'entorn:
    LOCAL_WORKER_TOKEN   obligatori (mínim 24 caràcters): el mateix que PLENS_LOCAL_TOKEN a Clio
    PORT                 8000
    RESULTATS_HORES      24 (temps que es guarden els resultats per a Clio)
    + les del handler: HF_TOKEN, COMPUTE_TYPE (int8_float16 per a GPU de 6 GB), BATCH_SIZE (4-8)...
"""

import collections
import hmac
import multiprocessing as mp
import os
import queue
import threading
import time
import uuid

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

TOKEN = os.environ.get("LOCAL_WORKER_TOKEN", "")
PORT = int(os.environ.get("PORT", "8000"))
RESULTATS_S = int(float(os.environ.get("RESULTATS_HORES", "24")) * 3600)
TIMEOUT_DEFECTE_S = 4 * 3600
MAX_CUA = 50


# ─── Procés fill (models carregats) ──────────────────────────────────────────

def _proces_fill(feines, events):
    import handler as h  # importa torch/whisperx només al fill

    def progres(job, fase, valor):
        events.put(("progres", job["id"], {"fase": fase, "progres": int(valor)}))

    h._progress = progres  # el handler crida _progress(): substitueix el de RunPod
    gpu = None
    try:
        import torch
        gpu = torch.cuda.get_device_name(0) if torch.cuda.is_available() else None
    except Exception:
        pass
    events.put(("llest", None, {"gpu": gpu, "device": h.DEVICE, "compute_type": h.COMPUTE_TYPE}))
    while True:
        job = feines.get()
        if job is None:
            return
        try:
            out = h.handler(job)
            if isinstance(out, dict) and "error" in out and "segments" not in out:
                events.put(("error", job["id"], str(out["error"])[:2000]))
            else:
                events.put(("fet", job["id"], out))
        except Exception as e:  # noqa: BLE001 — qualsevol error va a la feina
            events.put(("error", job["id"], f"{type(e).__name__}: {e}"[:2000]))


# ─── Estat (procés principal) ────────────────────────────────────────────────

ctx = mp.get_context("spawn")  # CUDA no admet fork
lock = threading.RLock()
feines_estat = {}  # id → dict
cua = collections.deque()
actual = {"id": None, "inici": None}
fill = {"proces": None, "feines": None, "events": None, "info": {}, "llest": False}
comptadors = {"completed": 0, "failed": 0}


def _arrenca_fill():
    feines = ctx.Queue()
    events = ctx.Queue()
    p = ctx.Process(target=_proces_fill, args=(feines, events), daemon=True)
    p.start()
    fill.update(proces=p, feines=feines, events=events, llest=False)
    threading.Thread(target=_escolta, args=(events, p), daemon=True).start()


def _mata_fill():
    p = fill["proces"]
    if p is not None and p.is_alive():
        p.kill()
        p.join(10)
    _arrenca_fill()


def _acaba(job_id, status, output=None, error=None):
    with lock:
        f = feines_estat.get(job_id)
        if f is None or f["status"] in ("COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT"):
            return
        f.update(status=status, output=output, error=error, fi=time.time())
        if status == "COMPLETED":
            comptadors["completed"] += 1
        elif status in ("FAILED", "TIMED_OUT"):
            comptadors["failed"] += 1
        if actual["id"] == job_id:
            actual.update(id=None, inici=None)
    _despatxa()


def _escolta(events, proces):
    while True:
        try:
            tipus, job_id, dades = events.get(timeout=5)
        except queue.Empty:
            if not proces.is_alive():
                # El fill ha mort (sense memòria a la GPU?): la feina en curs falla
                with lock:
                    if fill["proces"] is proces:
                        _arrenca_fill()  # abans d'_acaba: la següent feina ha d'anar al fill nou
                        if actual["id"]:
                            _acaba(actual["id"], "FAILED", error="El procés de transcripció s'ha aturat (memòria de la GPU?)")
                return
            continue
        except (EOFError, OSError):
            return
        if tipus == "llest":
            with lock:
                fill.update(info=dades or {}, llest=True)
            print(f"[plens-local] Worker llest: {dades}", flush=True)
            continue
        with lock:
            f = feines_estat.get(job_id)
            if f is None:
                continue
            if tipus == "progres" and f["status"] == "IN_PROGRESS":
                f["output"] = dades
        if tipus == "fet":
            _acaba(job_id, "COMPLETED", output=dades)
        elif tipus == "error":
            _acaba(job_id, "FAILED", error=dades)


def _despatxa():
    with lock:
        if actual["id"] is not None:
            return
        while cua:
            job_id = cua.popleft()
            f = feines_estat.get(job_id)
            if not f or f["status"] != "IN_QUEUE":
                continue
            if f["caduca"] and time.time() > f["caduca"]:
                f.update(status="TIMED_OUT", error="La feina ha caducat a la cua (ttl)", fi=time.time())
                continue
            f.update(status="IN_PROGRESS", inici=time.time())
            actual.update(id=job_id, inici=time.time())
            fill["feines"].put({"id": job_id, "input": f["input"]})
            return


def _vigilant():
    """Temps màxim d'execució i neteja dels resultats antics."""
    while True:
        time.sleep(10)
        with lock:
            job_id = actual["id"]
            f = feines_estat.get(job_id) if job_id else None
            if f and time.time() - f["inici"] > f["timeout"]:
                print(f"[plens-local] {job_id}: temps màxim superat; es reinicia el worker", flush=True)
                actual.update(id=None, inici=None)
                f.update(status="TIMED_OUT", error="La feina ha superat el temps màxim d'execució", fi=time.time())
                comptadors["failed"] += 1
                _mata_fill()
                _despatxa()
            limit = time.time() - RESULTATS_S
            for k in [k for k, v in feines_estat.items() if v.get("fi") and v["fi"] < limit]:
                feines_estat.pop(k, None)


# ─── API ─────────────────────────────────────────────────────────────────────

app = FastAPI(title="Clio · worker local de plens", docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def autenticacio(request: Request, call_next):
    capcalera = request.headers.get("authorization", "")
    donat = capcalera[7:] if capcalera.lower().startswith("bearer ") else ""
    if not TOKEN or not hmac.compare_digest(donat.encode(), TOKEN.encode()):
        return JSONResponse({"error": "No autoritzat"}, status_code=401)
    return await call_next(request)


def _resposta(job_id, f):
    r = {"id": job_id, "status": f["status"]}
    if f.get("output") is not None:
        r["output"] = f["output"]
    if f.get("error"):
        r["error"] = f["error"]
    if f.get("inici"):
        r["delayTime"] = int((f["inici"] - f["creat"]) * 1000)
        r["executionTime"] = int(((f.get("fi") or time.time()) - f["inici"]) * 1000)
    return r


@app.post("/run")
async def run(request: Request):
    cos = await request.json()
    inp = cos.get("input") if isinstance(cos, dict) else None
    if not isinstance(inp, dict) or not isinstance(inp.get("audio_url"), str):
        raise HTTPException(400, "Falta input.audio_url")
    policy = cos.get("policy") or {}
    timeout = policy.get("executionTimeout")
    ttl = policy.get("ttl")
    with lock:
        if len(cua) >= MAX_CUA:
            raise HTTPException(429, "La cua del worker local és plena")
        job_id = f"local-{uuid.uuid4().hex}"
        ara = time.time()
        feines_estat[job_id] = {
            "status": "IN_QUEUE", "input": inp, "creat": ara, "inici": None, "fi": None, "output": None, "error": None,
            "timeout": min(24 * 3600, max(60, (timeout or TIMEOUT_DEFECTE_S * 1000) / 1000)),
            "caduca": ara + ttl / 1000 if isinstance(ttl, (int, float)) and ttl > 0 else None,
        }
        cua.append(job_id)
    _despatxa()
    return {"id": job_id, "status": "IN_QUEUE"}


@app.get("/status/{job_id}")
async def status(job_id: str):
    with lock:
        f = feines_estat.get(job_id)
        if f is None:
            raise HTTPException(404, "Feina no trobada")
        return _resposta(job_id, f)


@app.post("/cancel/{job_id}")
async def cancel(job_id: str):
    with lock:
        f = feines_estat.get(job_id)
        if f is None:
            raise HTTPException(404, "Feina no trobada")
        if f["status"] == "IN_QUEUE":
            f.update(status="CANCELLED", fi=time.time())
        elif f["status"] == "IN_PROGRESS" and actual["id"] == job_id:
            # No es pot aturar la GPU a mitges sense matar el procés
            actual.update(id=None, inici=None)
            f.update(status="CANCELLED", fi=time.time(), output=None)
            _mata_fill()
        estat = f["status"]
    _despatxa()
    return {"id": job_id, "status": estat}


@app.get("/health")
async def health():
    with lock:
        en_cua = sum(1 for k in cua if feines_estat.get(k, {}).get("status") == "IN_QUEUE")
        return {
            "jobs": {"inQueue": en_cua, "inProgress": 1 if actual["id"] else 0, **comptadors},
            "workers": {"ready": 1 if fill["llest"] and not actual["id"] else 0, "running": 1 if actual["id"] else 0, "initializing": 0 if fill["llest"] else 1},
            **fill["info"],
        }


if __name__ == "__main__":
    if len(TOKEN) < 24:
        raise SystemExit("Cal LOCAL_WORKER_TOKEN (mínim 24 caràcters), el mateix que PLENS_LOCAL_TOKEN a Clio")
    _arrenca_fill()
    threading.Thread(target=_vigilant, daemon=True).start()
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="info", access_log=False)
