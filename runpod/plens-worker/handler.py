"""
Worker de RunPod Serverless per transcriure els plens municipals de Clio.

WhisperX: Whisper large-v3 (faster-whisper, per lots, VAD) + alineació de
paraules (wav2vec2) + diarització de parlants (pyannote).

Entrada (job["input"]):
    audio_url      URL pública de l'àudio (obligatori; enllaç temporal de Clio)
    model          "large-v3" (defecte) | "large-v3-turbo" | ...
    language       "ca" | "es" | ... | null (detecció automàtica)
    diarize        true (defecte)
    min_speakers   opcional
    max_speakers   opcional
    batch_size     opcional (defecte BATCH_SIZE o 16)
    words          opcional (defecte false): inclou els temps per paraula de l'alineació

Sortida:
    { "segments": [{ "start", "end", "text", "speaker", "words"? }], "language", "model",
      "duration", "diarized" }
    "words" (només amb words=true): [{ "word", "start", "end" }] (paraules sense temps s'ometen)

Progrés: runpod.serverless.progress_update(job, {"fase": str, "progres": 0-100})

Variables d'entorn: HF_TOKEN (diarització; cal acceptar les condicions del
model de pyannote a Hugging Face), DIARIZATION_MODEL, BATCH_SIZE, COMPUTE_TYPE.
"""

import gc
import os
import tempfile
import time

import requests
import runpod
import torch
import whisperx

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
COMPUTE_TYPE = os.environ.get("COMPUTE_TYPE", "float16" if DEVICE == "cuda" else "int8")
DEFAULT_BATCH = int(os.environ.get("BATCH_SIZE", "16"))
HF_TOKEN = os.environ.get("HF_TOKEN") or os.environ.get("HUGGINGFACE_TOKEN")
DIARIZATION_MODEL = os.environ.get("DIARIZATION_MODEL", "pyannote/speaker-diarization-community-1")
MAX_AUDIO_BYTES = int(os.environ.get("MAX_AUDIO_MB", "2048")) * 1024 * 1024

# Models carregats un sol cop per worker (els workers "calents" els reutilitzen)
_whisper = {}
_align = {}
_diarize = None


def _progress(job, fase, progres):
    try:
        runpod.serverless.progress_update(job, {"fase": fase, "progres": int(progres)})
    except Exception:  # el progrés mai no ha de fer fallar la feina
        pass


def _load_whisper(name):
    if name not in _whisper:
        _whisper.clear()
        gc.collect()
        torch.cuda.empty_cache() if DEVICE == "cuda" else None
        _whisper[name] = whisperx.load_model(name, DEVICE, compute_type=COMPUTE_TYPE)
    return _whisper[name]


def _load_align(language):
    if language not in _align:
        _align[language] = whisperx.load_align_model(language_code=language, device=DEVICE)
    return _align[language]


def _load_diarize():
    global _diarize
    if _diarize is None:
        if not HF_TOKEN:
            raise RuntimeError("Falta HF_TOKEN per a la diarització de parlants")
        try:
            from whisperx.diarize import DiarizationPipeline
        except ImportError:  # versions antigues
            DiarizationPipeline = whisperx.DiarizationPipeline
        try:
            _diarize = DiarizationPipeline(model_name=DIARIZATION_MODEL, use_auth_token=HF_TOKEN, device=DEVICE)
        except TypeError:  # API nova (token=)
            _diarize = DiarizationPipeline(model_name=DIARIZATION_MODEL, token=HF_TOKEN, device=DEVICE)
    return _diarize


def _download(job, url, dest):
    last_err = None
    for intent in range(4):
        try:
            with requests.get(url, stream=True, timeout=(15, 120)) as r:
                r.raise_for_status()
                total = int(r.headers.get("content-length") or 0)
                if total and total > MAX_AUDIO_BYTES:
                    raise RuntimeError("L'àudio supera la mida màxima permesa")
                done = 0
                last = 0
                with open(dest, "wb") as f:
                    for chunk in r.iter_content(chunk_size=1 << 20):
                        f.write(chunk)
                        done += len(chunk)
                        if done > MAX_AUDIO_BYTES:
                            raise RuntimeError("L'àudio supera la mida màxima permesa")
                        if total and time.time() - last > 3:
                            last = time.time()
                            _progress(job, f"GPU: descarregant l'àudio {done * 100 // total}%", done * 5 // total)
            return
        except requests.HTTPError as e:
            if e.response is not None and e.response.status_code in (403, 404, 410):
                raise RuntimeError(f"No s'ha pogut descarregar l'àudio (HTTP {e.response.status_code}): l'enllaç ha caducat?")
            last_err = e
        except requests.RequestException as e:
            last_err = e
        time.sleep(2 ** intent)
    raise RuntimeError(f"No s'ha pogut descarregar l'àudio: {last_err}")


def handler(job):
    inp = job.get("input") or {}
    url = inp.get("audio_url")
    if not url or not isinstance(url, str) or not url.startswith(("http://", "https://")):
        return {"error": "Falta audio_url"}

    model_name = inp.get("model") or "large-v3"
    language = inp.get("language") or None
    diarize = inp.get("diarize", True)
    batch_size = int(inp.get("batch_size") or DEFAULT_BATCH)

    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "audio." + (inp.get("audio_format") or "mp3"))
        _progress(job, "GPU: descarregant l'àudio", 0)
        _download(job, url, path)

        _progress(job, "Carregant el model Whisper", 6)
        audio = whisperx.load_audio(path)
        duration = round(len(audio) / 16000, 2)

        model = _load_whisper(model_name)
        _progress(job, f"Transcrivint amb Whisper {model_name}", 10)
        result = model.transcribe(audio, batch_size=batch_size, language=language)
        lang = result.get("language") or language or "ca"

        # Alineació de paraules (millora els temps i l'assignació de parlants)
        _progress(job, "Alineant les paraules", 60)
        try:
            align_model, metadata = _load_align(lang)
            result = whisperx.align(result["segments"], align_model, metadata, audio, DEVICE, return_char_alignments=False)
        except Exception as e:  # idioma sense model d'alineació: es continua
            print(f"[plens] Alineació no disponible per a '{lang}': {e}")

        diarized = False
        if diarize:
            _progress(job, "Separant els parlants", 75)
            kwargs = {}
            if inp.get("min_speakers"):
                kwargs["min_speakers"] = int(inp["min_speakers"])
            if inp.get("max_speakers"):
                kwargs["max_speakers"] = int(inp["max_speakers"])
            diarize_segments = _load_diarize()(audio, **kwargs)
            result = whisperx.assign_word_speakers(diarize_segments, result)
            diarized = True

        _progress(job, "Preparant el resultat", 97)
        with_words = bool(inp.get("words"))
        segments = []
        for s in result["segments"]:
            if not (s.get("text") or "").strip():
                continue
            seg = {
                "start": round(float(s.get("start", 0)), 2),
                "end": round(float(s.get("end", 0)), 2),
                "text": (s.get("text") or "").strip(),
                "speaker": s.get("speaker"),
            }
            if with_words:
                seg["words"] = [
                    {"word": w.get("word", "").strip(), "start": round(float(w["start"]), 2), "end": round(float(w["end"]), 2)}
                    for w in (s.get("words") or [])
                    if w.get("start") is not None and w.get("end") is not None and (w.get("word") or "").strip()
                ]
            segments.append(seg)

    gc.collect()
    if DEVICE == "cuda":
        torch.cuda.empty_cache()

    return {
        "segments": segments,
        "language": lang,
        "model": model_name,
        "duration": duration,
        "diarized": diarized,
    }


if __name__ == "__main__":
    # RunPod Serverless. En local (PC amb GPU pròpia), local_server.py importa
    # aquest mòdul i crida handler() directament.
    runpod.serverless.start({"handler": handler})
