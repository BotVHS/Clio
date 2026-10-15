# Worker de RunPod per als plens municipals

Transcripció dels plens de la pestanya **Plens** dels espais municipals de Clio:
**Whisper large-v3** (via WhisperX / faster-whisper) + alineació de paraules +
**diarització de parlants** (pyannote).

```
Clio (NAS)                                      RunPod Serverless
──────────                                      ─────────────────
yt-dlp → àudio mp3 mono 16 kHz
enllaç públic temporal (24 h) ── audio_url ──▶  POST /v2/{endpoint}/run
seguiment cada 10 s           ◀── estat ─────  GET  /v2/{endpoint}/status/{id}
desa la transcripció          ◀── segments ──  (worker: WhisperX + pyannote)
```

## 1. Preparar Hugging Face (diarització)

1. Crea un token a <https://huggingface.co/settings/tokens> (lectura).
2. Accepta les condicions d'ús de
   [`pyannote/speaker-diarization-community-1`](https://huggingface.co/pyannote/speaker-diarization-community-1)
   amb el mateix compte (és el model que fan servir les versions actuals de WhisperX;
   si fixes `DIARIZATION_MODEL=pyannote/speaker-diarization-3.1`, accepta també aquest i
   [`pyannote/segmentation-3.0`](https://huggingface.co/pyannote/segmentation-3.0)).

## 2. Crear l'endpoint serverless

**Opció A — des de GitHub (recomanada):** RunPod → Serverless → *New Endpoint* →
*GitHub Repo* → aquest repositori, branca `main`, *Dockerfile path*
`runpod/plens-worker/Dockerfile`, *Build context* `runpod/plens-worker`.

**Opció B — imatge pròpia:**
```bash
cd runpod/plens-worker
docker build --platform linux/amd64 -t <usuari>/clio-plens-worker:1 .
docker push <usuari>/clio-plens-worker:1
```

### Configuració recomanada (cost mínim)

| Paràmetre | Valor | Per què |
|---|---|---|
| GPU | 24 GB (L4, A5000, RTX 4090) | large-v3 + diarització en necessiten ~10-16 GB |
| **Active workers (min)** | **0** | Amb 1 o més, factura les 24 h encara que no facis res |
| Max workers | 3 | Igual que `PLENS_CONCURRENCIA` (plens en paral·lel) |
| Idle timeout | 5 s | Temps que el worker queda engegat després d'una feina |
| Execution timeout | 10800 s (3 h) | Clio també l'envia per feina (`PLENS_RUNPOD_TIMEOUT_MIN`) |
| FlashBoot | Activat | Arrencades més ràpides (menys temps facturat) |
| Variables d'entorn | `HF_TOKEN=hf_...` | Diarització |

Variables opcionals del worker: `DIARIZATION_MODEL` (per defecte
`pyannote/speaker-diarization-community-1`), `BATCH_SIZE` (16), `COMPUTE_TYPE` (`float16`).

## 3. Cal "aturar" el servidor perquè no cobri?

**No.** Un endpoint serverless amb *Active workers = 0* escala a zero sol: RunPod
només factura mentre un worker està engegat (arrencada + execució + els 5 s
d'*idle timeout*). Quan la cua de Clio queda buida, els workers s'apaguen i no
hi ha cap cost.

El que sí podria costar diners són **feines òrfenes** (que continuen a la GPU
quan ja no interessen). Clio les evita:

- Cada feina s'envia amb `policy.executionTimeout` i `policy.ttl`, de manera que
  RunPod la mata si s'allarga massa.
- **Cancel·lar** o **eliminar** un ple a Clio crida `POST /cancel/{jobId}`.
- Si el seguiment supera el temps màxim, Clio també la cancel·la.
- En reiniciar Clio, els plens a mitges es reprenen (no es tornen a enviar).

Assegura't, doncs, que *Active workers* és 0. (Si un endpoint queda 7 dies sense
peticions, RunPod en posa els *Max workers* a 0; si passa, torna'ls a 3.)

## 4. Configurar Clio

```env
RUNPOD_API_KEY=rpa_...                 # RunPod → Settings → API Keys
RUNPOD_PLENS_ENDPOINT_ID=abc123xyz     # ID de l'endpoint
PLENS_PUBLIC_BASE_URL=https://clio.exemple.cat   # accessible des d'Internet
PLENS_CONCURRENCIA=3
PLENS_IDIOMA=ca                        # buit = detecció automàtica
```

`PLENS_PUBLIC_BASE_URL` ha de ser accessible des d'Internet (RunPod hi descarrega
l'àudio per l'enllaç temporal `/api/public/plens/audio/{token}`). Si Clio només és
a la xarxa local (p. ex. `http://192.168.1.50:3638`), cal publicar-la amb un
túnel (Cloudflare Tunnel, Tailscale Funnel...) o un proxy invers. Només cal que
sigui pública la ruta `/api/public/plens/audio/`.

Altres opcions: `PLENS_WHISPER_MODEL` (`large-v3`, o `large-v3-turbo` per anar
més ràpid amb una mica menys de precisió), `PLENS_MAX_PARLANTS`,
`PLENS_AUDIO_FORMAT` (`mp3` | `wav`), `PLENS_RUNPOD_TIMEOUT_MIN` (180),
`PLENS_MAX_DURADA_HORES` (8), `PLENS_AUDIO_RETENCIO_DIES` (7),
`PLENS_YTDLP_COOKIES` (fitxer `cookies.txt` si YouTube demana verificació).

## 5. Servidor local amb GPU pròpia (alternativa gratuïta a RunPod)

El mateix worker pot córrer en un PC propi amb GPU NVIDIA (p. ex. **Windows +
RTX 2060**) amb `local_server.py`, que exposa la mateixa API que RunPod. Clio el
crida per un **Cloudflare Tunnel**, sense obrir ports al router. A Clio, cada
municipi tria qui transcriu a **Configuració → Transcripció** (Automàtic,
Servidor propi o RunPod).

```
Clio (Synology)                         PC Windows (Docker Desktop + GPU)
───────────────                         ────────────────────────────────
POST https://plens-gpu.exemple.cat/run ──▶ Cloudflare ──▶ cloudflared ──▶ local_server.py (WhisperX)
  Authorization: Bearer <token>                                          │
◀── /status/{id} cada 10 s                                               │
/api/public/plens/audio/{token} ◀──────── baixa l'àudio ─────────────────┘
```

Rendiment orientatiu amb una RTX 2060 (6 GB): un ple de 3 h, ~20-30 min amb
`large-v3` (transcripció + parlants + temps per paraula). Una feina alhora: la
resta espera a la cua del PC.

### 5.1 Preparar Windows

1. Controlador NVIDIA recent (Game Ready o Studio).
2. [Docker Desktop](https://www.docker.com/products/docker-desktop/) amb el backend
   **WSL 2** (Settings → General). La GPU hi arriba sola; comprova-ho amb:
   `docker run --rm --gpus all nvidia/cuda:12.4.1-base-ubuntu22.04 nvidia-smi`
3. Docker Desktop → Settings → General → *Start Docker Desktop when you sign in*
   (i configura Windows perquè no entri en repòs mentre transcriu).

### 5.2 Crear el túnel de Cloudflare

1. Cloudflare Zero Trust → **Networks → Tunnels → Create a tunnel** → *Cloudflared*
   → entorn **Docker**: copia el **token** (la part després de `--token`).
2. **Public hostname**: p. ex. `plens-gpu.exemple.cat` → Service **HTTP** →
   `plens-worker:8000`.
3. (Recomanat) Protegeix el hostname amb **Cloudflare Access** amb una política
   *Service Auth* i un **Service token**: Clio n'enviarà les capçaleres
   (`PLENS_LOCAL_CF_ACCESS_CLIENT_ID` / `_SECRET`). El worker ja exigeix el seu
   token igualment.

### 5.3 Engegar el worker

```powershell
cd runpod\plens-worker
copy .env.local.example .env     # omple LOCAL_WORKER_TOKEN, HF_TOKEN i CLOUDFLARE_TUNNEL_TOKEN
docker compose -f docker-compose.local.yml up -d --build
docker compose -f docker-compose.local.yml logs -f plens-worker   # «Worker llest: {'gpu': 'NVIDIA GeForce RTX 2060', ...}»
```

La primera construcció baixa uns 8-10 GB (CUDA, PyTorch i el model). Amb una GPU
de 6 GB es fa servir `COMPUTE_TYPE=int8_float16` i `BATCH_SIZE=4` (per defecte al
compose); amb una de 12 GB, `float16` i `8`.

### 5.4 Configurar Clio

```env
PLENS_LOCAL_URL=https://plens-gpu.exemple.cat
PLENS_LOCAL_TOKEN=<el mateix LOCAL_WORKER_TOKEN>
# Opcionals:
PLENS_LOCAL_CF_ACCESS_CLIENT_ID=xxxx.access
PLENS_LOCAL_CF_ACCESS_CLIENT_SECRET=yyyy
# Des d'on baixa l'àudio el PC (si és a la mateixa xarxa que el Synology no cal URL pública):
PLENS_LOCAL_AUDIO_BASE_URL=http://192.168.1.50:3638
```

Reinicia Clio i ves a **Configuració → Transcripció** del municipi: hi veuràs si el
servidor propi respon i quina GPU té, i podràs triar-lo.

- **Automàtic**: el servidor propi si respon (es comprova cada minut); si no, RunPod.
- Si el PC s'apaga amb un ple a mitges, el ple queda en error («el servidor propi
  ja no troba la feina» o «no respon») i es pot tornar a provar.
- Cancel·lar un ple a Clio atura també la feina al PC.

## Contracte

Entrada:
```json
{ "input": { "audio_url": "https://…", "model": "large-v3", "language": "ca", "diarize": true,
             "min_speakers": 2, "max_speakers": 25, "words": false } }
```
Sortida:
```json
{ "segments": [{ "start": 0.0, "end": 4.2, "text": "Bon dia…", "speaker": "SPEAKER_00" }],
  "language": "ca", "model": "large-v3", "duration": 7200.5, "diarized": true }
```
Amb `"words": true` (ho fa servir la transcripció amb IA dels vídeos del Parlament,
`lib/parlament-transcripcio-ia.ts`, pel mateix endpoint) cada segment porta també
`"words": [{ "word", "start", "end" }]`.

Durant l'execució el worker publica el progrés (`{"fase": "...", "progres": 0-100}`)
amb `runpod.serverless.progress_update`, que Clio mostra a la barra de progrés.

Proves locals (amb GPU): `python handler.py --test_input "$(cat test_input.json)"`.
