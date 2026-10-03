"""
Worker de RunPod Serverless per a l'anàlisi IA dels decrets d'alcaldia de Clio.

Arrenca `vllm serve` com a subprocés a localhost (un cop per worker, en
importar el mòdul), espera que /health respongui i després reenvia cada feina
de RunPod a /v1/chat/completions. Amb `concurrency_modifier`, un mateix worker
accepta diverses feines alhora (MAX_CONCURRENCY) i vLLM les processa per lots
(continuous batching): és el que fa barat analitzar centenars de decrets.

Entrada (job["input"]):
    messages          [{ "role": "system"|"user"|"assistant", "content": str }]  (obligatori)
    max_tokens        defecte 4096 (1..32768)
    temperature       defecte 0.2 amb JSON; 0.7 (sense raonament) / 0.6 (amb raonament)
    top_p             defecte 0.8 / 0.95
    top_k             defecte 20
    presence_penalty  defecte 0 amb JSON, 1.0 altrament
    response_format   {"type": "json_object"} (només sense raonament)
    enable_thinking   defecte false (Qwen3: el raonament s'activa via plantilla)

Sortida:
    { "content": str, "reasoning": str | null,
      "usage": { "prompt_tokens": int, "completion_tokens": int }, "model": str,
      "max_model_len": int }

Model per defecte: Qwen/Qwen3.5-9B (dens, 9B, Apache-2.0) en FP8 sobre la marxa, amb
el context natiu sencer (262.144 tokens ≈ 800.000 caràcters) en una GPU de 48 GB
(A40 / A6000): el cost per decret més baix per analitzar-ne milers.

Variables d'entorn: MODEL_NAME, SERVED_MODEL_NAME, QUANTIZATION (defecte "fp8";
buit = BF16; no s'aplica als checkpoints ja quantitzats), MAX_MODEL_LEN (defecte
262144, el context natiu), MAX_CONCURRENCY, GPU_MEMORY_UTILIZATION, TENSOR_PARALLEL_SIZE,
REASONING_PARSER, ENFORCE_EAGER (1 = sense compilació ni CUDA graphs: arrencada més
curta, generació una mica més lenta), VLLM_EXTRA_ARGS, STARTUP_TIMEOUT, REQUEST_TIMEOUT, HF_TOKEN
(opcional; models públics no en calen).
"""

import asyncio
import os
import re
import shlex
import subprocess
import sys
import threading
import time

import requests
import runpod

MODEL_NAME = os.environ.get("MODEL_NAME", "Qwen/Qwen3.5-9B").strip()
SERVED_NAME = os.environ.get("SERVED_MODEL_NAME", MODEL_NAME).strip() or MODEL_NAME
# Quantització sobre la marxa per a models en BF16 (p. ex. Qwen3.5-9B): "fp8" o buit (BF16).
# Els checkpoints ja quantitzats (…-FP8, AWQ, GPTQ) la porten a la configuració.
QUANTIZATION = os.environ.get("QUANTIZATION", "fp8").strip().lower()
MAX_MODEL_LEN = int(os.environ.get("MAX_MODEL_LEN", "262144"))
MAX_CONCURRENCY = max(1, int(os.environ.get("MAX_CONCURRENCY", "32")))
GPU_UTIL = os.environ.get("GPU_MEMORY_UTILIZATION", "0.92")
TP_SIZE = os.environ.get("TENSOR_PARALLEL_SIZE", "1")
REASONING_PARSER = os.environ.get("REASONING_PARSER", "qwen3").strip()
# Mode eager: vLLM no compila el model (torch.compile) ni captura CUDA graphs en
# arrencar. Retalla l'arrencada en fred a canvi d'una generació una mica més lenta.
ENFORCE_EAGER = os.environ.get("ENFORCE_EAGER", "").strip().lower() in ("1", "true", "yes", "si", "sí")
EXTRA_ARGS = os.environ.get("VLLM_EXTRA_ARGS", "")
PORT = int(os.environ.get("VLLM_PORT", "8000"))
STARTUP_TIMEOUT = int(os.environ.get("STARTUP_TIMEOUT", "1800"))
REQUEST_TIMEOUT = int(os.environ.get("REQUEST_TIMEOUT", "1200"))
BASE = f"http://127.0.0.1:{PORT}"

THINK_RE = re.compile(r"<think>[\s\S]*?</think>", re.IGNORECASE)
# vLLM, quan la KV cache no hi cap: "...the estimated maximum model length is 230208."
KV_FIT_RE = re.compile(r"estimated maximum model length is (\d+)")

_proc = None
_ready = False
_startup_error = None
_fit_len = None  # context màxim que vLLM diu que hi cap (si no hi cap MAX_MODEL_LEN)


def _model_baked() -> bool:
    """El model és dins la imatge (build --build-arg BAKE_MODEL=...)?"""
    hub = os.path.join(os.environ.get("HF_HOME", "/models/hf"), "hub")
    return os.path.isdir(os.path.join(hub, "models--" + MODEL_NAME.replace("/", "--")))


def _env() -> dict:
    env = dict(os.environ)
    # Sense pesos a la imatge: es descarreguen al Network Volume (persisteix
    # entre arrencades en fred i entre workers) si n'hi ha un de muntat.
    if not _model_baked() and os.path.isdir("/runpod-volume"):
        env["HF_HOME"] = "/runpod-volume/huggingface"
        os.makedirs(env["HF_HOME"], exist_ok=True)
    token = os.environ.get("HF_TOKEN") or os.environ.get("HUGGINGFACE_TOKEN")
    if token:
        env["HF_TOKEN"] = token
    return env


def _pre_quantized(model: str) -> bool:
    """Checkpoint ja quantitzat (no se li ha de forçar cap altra quantització)."""
    return bool(re.search(r"(fp8|awq|gptq|int4|int8|gguf|bnb)", model, re.IGNORECASE))


def _start_vllm() -> None:
    global _proc, _fit_len
    _fit_len = None
    cmd = [
        "vllm", "serve", MODEL_NAME,
        "--host", "127.0.0.1",
        "--port", str(PORT),
        "--served-model-name", SERVED_NAME,
        "--max-model-len", str(MAX_MODEL_LEN),
        "--gpu-memory-utilization", str(GPU_UTIL),
        "--tensor-parallel-size", str(TP_SIZE),
        "--max-num-seqs", str(max(MAX_CONCURRENCY, 8)),
        "--enable-prefix-caching",
    ]
    if QUANTIZATION and not _pre_quantized(MODEL_NAME):
        cmd += ["--quantization", QUANTIZATION]
    if REASONING_PARSER:
        cmd += ["--reasoning-parser", REASONING_PARSER]
    if ENFORCE_EAGER and "--enforce-eager" not in EXTRA_ARGS:
        cmd += ["--enforce-eager"]
    if EXTRA_ARGS.strip():
        cmd += shlex.split(EXTRA_ARGS)
    print(f"[decrets-llm] Arrencant vLLM: {' '.join(cmd)}", flush=True)
    _proc = subprocess.Popen(
        cmd, env=_env(), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1
    )
    threading.Thread(target=_pipe_logs, args=(_proc,), daemon=True).start()


def _pipe_logs(proc) -> None:
    """Reenvia la sortida de vLLM als logs i en captura el context que hi cap."""
    global _fit_len
    for line in proc.stdout:
        sys.stdout.write(line)
        m = KV_FIT_RE.search(line)
        if m:
            _fit_len = int(m.group(1))
    sys.stdout.flush()


def _wait_ready() -> None:
    global _ready, _startup_error, MAX_MODEL_LEN
    t0 = time.time()
    retried = False
    while time.time() - t0 < STARTUP_TIMEOUT:
        if _proc is not None and _proc.poll() is not None:
            time.sleep(1)  # que el fil de logs llegeixi les darreres línies
            # La KV cache del context sencer no cap a la GPU (p. ex. una GPU amb
            # menys memòria lliure de la prevista): es torna a arrencar una vegada
            # amb el context màxim que vLLM diu que hi cap. Clio s'hi adapta amb
            # el max_model_len de les respostes.
            if not retried and _fit_len and _fit_len < MAX_MODEL_LEN:
                retried = True
                new_len = _fit_len // 1024 * 1024 or _fit_len
                print(
                    f"[decrets-llm] El context de {MAX_MODEL_LEN} tokens no hi cap a la GPU; "
                    f"es torna a arrencar amb {new_len}",
                    flush=True,
                )
                MAX_MODEL_LEN = new_len
                _start_vllm()
                continue
            _startup_error = f"vLLM s'ha aturat en arrencar (codi {_proc.returncode})"
            print(f"[decrets-llm] {_startup_error}", flush=True)
            return
        try:
            if requests.get(f"{BASE}/health", timeout=5).status_code == 200:
                _ready = True
                print(f"[decrets-llm] vLLM a punt en {time.time() - t0:.0f} s ({MODEL_NAME})", flush=True)
                return
        except requests.RequestException:
            pass
        time.sleep(2)
    _startup_error = f"vLLM no ha arrencat en {STARTUP_TIMEOUT} s"
    print(f"[decrets-llm] {_startup_error}", flush=True)


def strip_think(text: str) -> str:
    """Treu els blocs <think>…</think> (i un </think> orfe al principi)."""
    if not text:
        return ""
    text = THINK_RE.sub("", text)
    if "</think>" in text:
        text = text.split("</think>", 1)[1]
    return text.strip()


def _num(value, default, lo, hi):
    try:
        v = float(value)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, v))


def build_payload(inp: dict) -> dict:
    messages = inp.get("messages")
    if not isinstance(messages, list) or not messages:
        raise ValueError("Falta messages")
    clean = []
    for m in messages:
        if not isinstance(m, dict):
            raise ValueError("Missatge no vàlid")
        role = m.get("role")
        content = m.get("content")
        if role not in ("system", "user", "assistant") or not isinstance(content, str):
            raise ValueError("Missatge no vàlid (role/content)")
        clean.append({"role": role, "content": content})

    thinking = bool(inp.get("enable_thinking", False))
    rf = inp.get("response_format")
    json_mode = isinstance(rf, dict) and rf.get("type") == "json_object"

    payload = {
        "model": SERVED_NAME,
        "messages": clean,
        "max_tokens": int(_num(inp.get("max_tokens"), 4096, 1, 32768)),
        "temperature": _num(inp.get("temperature"), 0.6 if thinking else (0.2 if json_mode else 0.7), 0.0, 2.0),
        "top_p": _num(inp.get("top_p"), 0.95 if thinking else 0.8, 0.01, 1.0),
        "top_k": int(_num(inp.get("top_k"), 20, -1, 200)),
        "presence_penalty": _num(inp.get("presence_penalty"), 0.0 if json_mode else 1.0, -2.0, 2.0),
        "chat_template_kwargs": {"enable_thinking": thinking},
    }
    # Sortida JSON forçada (guided decoding) només sense raonament: amb el
    # raonament actiu, la gramàtica impediria escriure'l.
    if json_mode and not thinking:
        payload["response_format"] = {"type": "json_object"}
    return payload


def _post(payload: dict) -> dict:
    r = requests.post(f"{BASE}/v1/chat/completions", json=payload, timeout=REQUEST_TIMEOUT)
    if r.status_code != 200:
        raise RuntimeError(f"vLLM HTTP {r.status_code}: {r.text[:500]}")
    return r.json()


async def handler(job):
    if not _ready:
        return {"error": _startup_error or "vLLM no està a punt"}
    try:
        payload = build_payload(job.get("input") or {})
    except ValueError as e:
        return {"error": str(e)}
    try:
        data = await asyncio.to_thread(_post, payload)
    except Exception as e:  # noqa: BLE001 — l'error torna a Clio
        return {"error": f"Error del model: {e}"}

    choice = (data.get("choices") or [{}])[0]
    msg = choice.get("message") or {}
    raw = msg.get("content") or ""
    reasoning = msg.get("reasoning_content") or msg.get("reasoning")
    if not reasoning:
        m = THINK_RE.search(raw)
        reasoning = m.group(0)[7:-8].strip() if m else None
    usage = data.get("usage") or {}
    return {
        "content": strip_think(raw),
        "reasoning": reasoning or None,
        "finish_reason": choice.get("finish_reason"),
        "usage": {
            "prompt_tokens": int(usage.get("prompt_tokens") or 0),
            "completion_tokens": int(usage.get("completion_tokens") or 0),
        },
        "model": data.get("model") or SERVED_NAME,
        "max_model_len": MAX_MODEL_LEN,
    }


def concurrency_modifier(_current: int) -> int:
    return MAX_CONCURRENCY


if __name__ == "__main__":
    _start_vllm()
    _wait_ready()
    runpod.serverless.start({"handler": handler, "concurrency_modifier": concurrency_modifier})
