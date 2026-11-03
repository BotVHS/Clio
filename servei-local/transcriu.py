"""
Transcripció d'una feina del servei local (servei-local/server.py). S'executa en
un procés propi per feina: així es pot cancel·lar matant el procés i, en acabar,
la memòria de la GPU queda lliure per a Ollama.

Mateix pipeline que runpod/plens-worker/handler.py: WhisperX (Whisper large-v3,
faster-whisper per lots + VAD) + alineació de paraules (wav2vec2) + diarització
de parlants (pyannote).

Ús: python transcriu.py entrada.json sortida.json
    entrada.json  el camp "input" de la feina (mateix contracte que RunPod)
    sortida.json  { "segments", "language", "model", "duration", "diarized" } o { "error" }
Progrés: una línia JSON per esdeveniment a stdout: {"fase": str, "progres": 0-100}

Variables d'entorn: HF_TOKEN, DIARIZATION_MODEL, WHISPER_COMPUTE_TYPE,
WHISPER_BATCH_SIZE, WHISPER_MODEL_ALIASES ("alias=repo,alias2=repo2"),
WHISPER_INITIAL_PROMPT (1 = fa servir l'initial_prompt que envia Clio),
MAX_AUDIO_MB.
"""

import json
import os
import sys
import tempfile
import time

import torch  # abans de whisperx: deixa a l'abast les DLL de CUDA/cuDNN per a ctranslate2

import requests
import whisperx

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
COMPUTE_TYPE = os.environ.get("WHISPER_COMPUTE_TYPE") or ("int8_float16" if DEVICE == "cuda" else "int8")
DEFAULT_BATCH = int(os.environ.get("WHISPER_BATCH_SIZE") or "8")
HF_TOKEN = os.environ.get("HF_TOKEN") or os.environ.get("HUGGINGFACE_TOKEN")
DIARIZATION_MODEL = os.environ.get("DIARIZATION_MODEL") or "pyannote/speaker-diarization-community-1"
MAX_AUDIO_BYTES = int(os.environ.get("MAX_AUDIO_MB") or "2048") * 1024 * 1024
USE_INITIAL_PROMPT = os.environ.get("WHISPER_INITIAL_PROMPT") == "1"


def _aliases():
    out = {}
    for part in (os.environ.get("WHISPER_MODEL_ALIASES") or "").split(","):
        if "=" in part:
            k, v = part.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def progress(fase, progres):
    print(json.dumps({"fase": fase, "progres": int(progres)}, ensure_ascii=False), flush=True)


def download(url, dest):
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
                            progress(f"GPU local: descarregant l'àudio {done * 100 // total}%", done * 5 // total)
            return
        except requests.HTTPError as e:
            if e.response is not None and e.response.status_code in (403, 404, 410):
                raise RuntimeError(f"No s'ha pogut descarregar l'àudio (HTTP {e.response.status_code}): l'enllaç ha caducat?")
            last_err = e
        except requests.RequestException as e:
            last_err = e
        time.sleep(2 ** intent)
    raise RuntimeError(f"No s'ha pogut descarregar l'àudio: {last_err}")


def load_diarize():
    if not HF_TOKEN:
        raise RuntimeError("Falta HF_TOKEN per a la diarització de parlants (servei.env)")
    try:
        from whisperx.diarize import DiarizationPipeline
    except ImportError:  # versions antigues
        DiarizationPipeline = whisperx.DiarizationPipeline
    try:
        return DiarizationPipeline(model_name=DIARIZATION_MODEL, token=HF_TOKEN, device=DEVICE)
    except TypeError:  # API antiga (use_auth_token=)
        return DiarizationPipeline(model_name=DIARIZATION_MODEL, use_auth_token=HF_TOKEN, device=DEVICE)


def free_gpu():
    import gc

    gc.collect()
    if DEVICE == "cuda":
        torch.cuda.empty_cache()


def transcribe(inp):
    url = inp.get("audio_url")
    if not url or not isinstance(url, str) or not url.startswith(("http://", "https://")):
        return {"error": "Falta audio_url"}

    model_name = inp.get("model") or "large-v3"
    language = inp.get("language") or None
    diarize = inp.get("diarize", True)
    batch_size = int(inp.get("batch_size") or DEFAULT_BATCH)
    asr_options = {}
    if USE_INITIAL_PROMPT and inp.get("initial_prompt"):
        asr_options["initial_prompt"] = str(inp["initial_prompt"])[:1000]

    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "audio." + (inp.get("audio_format") or "mp3"))
        progress("GPU local: descarregant l'àudio", 0)
        download(url, path)

        progress("Carregant el model Whisper", 6)
        audio = whisperx.load_audio(path)
        duration = round(len(audio) / 16000, 2)

        model = whisperx.load_model(
            _aliases().get(model_name, model_name), DEVICE, compute_type=COMPUTE_TYPE, language=language, asr_options=asr_options or None
        )
        progress(f"Transcrivint amb Whisper {model_name}", 10)
        result = model.transcribe(audio, batch_size=batch_size, language=language)
        lang = result.get("language") or language or "ca"
        del model
        free_gpu()

        # Alineació de paraules (millora els temps i l'assignació de parlants)
        progress("Alineant les paraules", 60)
        try:
            align_model, metadata = whisperx.load_align_model(language_code=lang, device=DEVICE)
            result = whisperx.align(result["segments"], align_model, metadata, audio, DEVICE, return_char_alignments=False)
            del align_model
            free_gpu()
        except Exception as e:  # idioma sense model d'alineació: es continua
            print(f"[transcriu] Alineació no disponible per a '{lang}': {e}", file=sys.stderr)

        diarized = False
        if diarize:
            progress("Separant els parlants", 75)
            kwargs = {}
            if inp.get("min_speakers"):
                kwargs["min_speakers"] = int(inp["min_speakers"])
            if inp.get("max_speakers"):
                kwargs["max_speakers"] = int(inp["max_speakers"])
            diarize_segments = load_diarize()(audio, **kwargs)
            result = whisperx.assign_word_speakers(diarize_segments, result)
            diarized = True

        progress("Preparant el resultat", 97)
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

    return {"segments": segments, "language": lang, "model": model_name, "duration": duration, "diarized": diarized}


def main():
    entrada, sortida = sys.argv[1], sys.argv[2]
    with open(entrada, encoding="utf-8") as f:
        inp = json.load(f)
    try:
        out = transcribe(inp)
    except Exception as e:
        out = {"error": f"{type(e).__name__}: {e}"[:2000]}
    with open(sortida, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)


if __name__ == "__main__":
    main()
