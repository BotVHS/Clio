# Servei local de GPU per a Clio

Servei propi, en un PC amb GPU NVIDIA, que fa la mateixa feina que els endpoints de
RunPod: transcripció (`runpod/plens-worker`) i model de llenguatge
(`runpod/decrets-llm`, servit amb Ollama). A Clio és una opció més: **Admin → Sistema**
(qui transcriu) i **Configuració → Model d'IA** de cada espai ("Servidor local").

```
Clio (NAS)                                   PC amb GPU (port 47831, túnel de Cloudflare)
──────────                                   ─────────────────────────────────────────────
plens / reunions / Parlament
  POST /v2/local-plens/run       ─────────▶  cua (una feina alhora)
  GET  /v2/local-plens/status/…  ◀─────────    └▶ transcriu.py: WhisperX large-v3
                                                   + alineació + pyannote (procés propi)
Model d'IA "Servidor local", correcció de transcripcions
  POST /v2/local-llm/run         ─────────▶  Ollama /api/chat (qwen3.5:35b-a3b)
Admin → Sistema
  GET  /estat                    ─────────▶  GPU, cua, feina en curs, models
Altres usos d'Ollama (opcional)
  /ollama/api/…                  ─────────▶  proxy a Ollama (127.0.0.1:11434)
```

- **GPU compartida (6 GB)**: abans de cada transcripció s'espera que acabin les
  peticions a Ollama en curs i se'n descarreguen els models; mentre dura, les
  peticions noves a Ollama es fan amb CPU (`num_gpu: 0`): més lentes, però no fallen.
- **Feines persistents**: si el servei es reinicia, les transcripcions a la cua o a
  mitges es tornen a començar; Clio continua el seguiment com si res.
- **Cancel·lació real**: cada transcripció és un procés propi; cancel·lar a Clio el
  mata a l'instant i allibera la GPU.
- **Privacitat**: les peticions a l'LLM (poden dur contingut de reunions) només viuen
  en memòria; mai no es desen a disc.

## Seguretat

| Mesura | Com |
|---|---|
| Clau d'API | `Authorization: Bearer <SERVEI_API_KEY>` a totes les rutes (excepte `/salut`); comparació en temps constant. La clau es genera sola (64 caràcters aleatoris) |
| HTTPS | Es publica amb un **túnel de Cloudflare**: xifrat i sense obrir cap port del router |
| Força bruta | 10 claus incorrectes des d'una IP → bloqueig de 15 minuts, i tot queda al registre. Darrere el túnel, la IP real es pren de `CF-Connecting-IP` |
| IPs permeses (opcional) | `SERVEI_IPS_PERMESES`; buit = totes |
| Ollama tancat | Recomanat: que Ollama només escolti a `127.0.0.1` (Ollama → Settings → desactiva *Expose Ollama to the network*). Així l'única entrada és aquest servei, amb clau |

### Túnel de Cloudflare

Al `config.yml` de `cloudflared` (o des de Zero Trust → Networks → Tunnels):

```yaml
ingress:
  - hostname: gpu.exemple.cat
    service: http://127.0.0.1:47831
  - service: http_status:404
```

## Instal·lació

Requisits: Windows amb GPU NVIDIA (controlador ≥ 525), Python 3.12 (`py -3.12`),
ffmpeg al PATH i Ollama instal·lat.

```powershell
powershell -ExecutionPolicy Bypass -File servei-local\posar-en-marxa.ps1
```

Crea `A:\ClioServeiIA\` (entorn de Python, codi, models, feines i registre), genera
`servei.env` amb una clau nova i registra la tasca programada **Clio Servei IA**
(arrenca en iniciar la sessió i es reinicia sola si cau). Torna-ho a executar per
actualitzar el codi.

Després, a `A:\ClioServeiIA\servei.env`, posa `HF_TOKEN`: un token de lectura de
Hugging Face amb les condicions de
[`pyannote/speaker-diarization-community-1`](https://huggingface.co/pyannote/speaker-diarization-community-1)
acceptades (sense, no se separen els parlants). Reinicia la tasca
(`Restart-ScheduledTask "Clio Servei IA"`) o torna a executar l'script.

La primera transcripció baixa Whisper large-v3 (~3 GB) i els models d'alineació.

## Configurar Clio

Aplica la migració `20261124090000_configuracio_sistema` i posa a l'entorn de Clio:

```env
SERVEI_LOCAL_URL=https://gpu.exemple.cat        # el túnel (o http://IP:47831 a la xarxa local)
SERVEI_LOCAL_API_KEY=<SERVEI_API_KEY del servei>
# Opcionals: SERVEI_LOCAL_MODEL (qwen3.5:35b-a3b), SERVEI_LOCAL_MAX_CONTEXT (32768),
# TRANSCRIPCIO_PROVEIDOR (AUTO | RUNPOD | LOCAL: el valor mentre no es triï a Admin → Sistema)
```

A la interfície:

- **Admin → Sistema → Servidor local de GPU**: estat en viu (GPU, cua, models), **qui
  transcriu** plens, reunions i Parlament (Automàtic / RunPod / Servidor local) i quin
  model fa la **correcció de transcripcions**. Les feines ja enviades acaben on van
  començar.
- **Configuració → Model d'IA** de cada espai: opció **Servidor local (GPU pròpia)** per
  a decrets, fitxes dels regidors, preparació del ple i reunions. No entra a
  l'automàtic: cal triar-la.

L'àudio el descarrega el PC des de la URL pública de Clio (`PLENS_PUBLIC_BASE_URL`), com
feia RunPod. Amb el servidor local convé `PLENS_CONCURRENCIA=1`: en fa una alhora.

Les funcions que parlen directament amb Ollama (Drive, premsa, embeddings…) també poden
fer servir aquest PC: `OLLAMA_HOST=https://gpu.exemple.cat/ollama` i
`OLLAMA_API_KEY=<SERVEI_API_KEY>`.

## Models

| Ús | Model | Notes |
|---|---|---|
| Transcripció | Whisper **large-v3** (`int8_float16`, lots de 8) | ~3-4 GB de VRAM |
| Català (opcional) | `large-v3-ca` → `projecte-aina/faster-whisper-large-v3-ca-3catparla` | Activa l'àlies a `WHISPER_MODEL_ALIASES` i posa `PLENS_WHISPER_MODEL=large-v3-ca` a Clio |
| Parlants | pyannote `speaker-diarization-community-1` | Necessita `HF_TOKEN` |
| LLM principal | `qwen3.5:35b-a3b` (MoE, 3B actius, 22 GB) | Correcció de plens i anàlisis. ~15 tokens/s; la primera crida carrega el model (~25-60 s) |
| LLM ràpid | `qwen3.5:9b` (6,6 GB) | `SERVEI_LLM_MODEL` per canviar-lo |

## Proves

```powershell
$k = (Select-String '^SERVEI_API_KEY=' A:\ClioServeiIA\servei.env).Line.Split('=',2)[1]
Invoke-RestMethod http://127.0.0.1:47831/salut
Invoke-RestMethod http://127.0.0.1:47831/estat -Headers @{Authorization="Bearer $k"}
```

Registre: `A:\ClioServeiIA\dades\servei.log` · errors de cada transcripció fallida:
`A:\ClioServeiIA\dades\treball\<id>\stderr.log`.
