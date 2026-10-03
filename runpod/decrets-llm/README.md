# Worker de RunPod per a l'anàlisi IA dels decrets

Model de llenguatge propi (autoallotjat a **RunPod Serverless**, Qwen3.8-27B-FP8 amb 262K tokens de
context per defecte) per a la pestanya **Decrets d'Alcaldia** i les **fitxes dels regidors** de Clio:

- **Anàlisi profunda de cada decret** (`lib/municipi-decrets-ia.ts`): categoria, imports,
  beneficiaris, procediment, fets, alertes (fraccionament, urgència…), rellevància
  política, preguntes de fiscalització…
- **Cerca IA** sobre tots els decrets (`lib/municipi-decrets-cerca.ts`): entén la
  pregunta, verifica els candidats un a un i en redacta la resposta amb xifres exactes.
- **Anàlisi de personalitat dels regidors** (`lib/municipi-regidor-perfil.ts`): tota
  l'activitat als plens, les anàlisis IA i els documents adjunts en una sola crida
  (centenars de milers de caràcters).

```
Clio (NAS)                                         RunPod Serverless (GPU 80 GB)
──────────                                         ─────────────────────────────
cua de decrets (DECRETS_IA_CONCURRENCIA=6)
  POST /v2/{endpoint}/run  { messages, … }  ──▶   handler.py ──▶ vLLM (localhost)
  GET  /v2/{endpoint}/status/{id} cada 2 s  ◀──   { content, usage, model }
desa l'anàlisi + embedding (model d'embeddings habitual de Clio)
```

## Model

Per defecte, **Qwen/Qwen3.8-27B-FP8** (checkpoint FP8 oficial) amb el **context natiu
sencer: 262.144 tokens ≈ 800.000 caràcters** (`MAX_MODEL_LEN=262144`).

Per què aquest model i aquest context:

- **Res no es retalla**: un decret llarg, o la fitxa d'un regidor amb tots els seus
  torns de paraula, les anàlisis IA i els documents adjunts, hi cap sencer. Clio
  calcula quant text pot enviar a partir del context del model
  (`RUNPOD_DECRETS_MAX_CONTEXT`, o el que informa el worker a cada resposta).
- **Qualitat**: el millor model dens d'una sola GPU de la família Qwen (agost 2026);
  bo en català, extracció estructurada i raonament sobre textos llargs.
- **Llicència Apache-2.0** (ús comercial i autoallotjament sense restriccions).
- **Memòria**: ~31 GB de pesos + memòria cau KV (~17 GB per a una petició de 262K
  tokens: només 16 de les 64 capes tenen atenció completa) → **GPU de 80 GB**.

| | **Qwen/Qwen3.8-27B-FP8** (defecte) | Qwen/Qwen3.5-9B (més barat) | Qwen/Qwen3.6-35B-A3B-FP8 |
|---|---|---|---|
| Arquitectura | Dens, 27B | Dens, 9B | MoE, 35B (3B actius) |
| Context (262K, sencer) | GPU de **80 GB** | GPU de **48 GB** (`QUANTIZATION=fp8`) | GPU de 80 GB |
| Qualitat (extracció, català, perfils) | La millor | Bona | Molt bona |
| Cost per hora | ~2,7-4,2 $/h | ~1-1,9 $/h | ~2,7 $/h |

Per canviar de model: `MODEL_NAME` (i la GPU de la taula). Els checkpoints ja
quantitzats (`…-FP8`, AWQ, GPTQ) no reben `--quantization`: el worker ho detecta pel nom.

### Raonament i sortida JSON

Qwen3.5/3.8 tenen el **raonament** (`<think>`) activat per defecte: Clio el desactiva
(`chat_template_kwargs.enable_thinking: false`) per a l'extracció JSON, que és
més ràpida i barata. L'extracció està reforçada (sobretot per si es fa servir un model petit):

- temperatura **0,2** i `response_format: json_object` (decodificació guiada de vLLM);
- prompt explícit amb un **exemple compacte** del JSON esperat;
- **reparació robusta del JSON** (tanques ```json, comes finals, respostes tallades);
- **un reintent amb retroacció**: si la sortida no valida (camps obligatoris,
  referències inexistents als acords o compromisos…), es torna a demanar al model
  amb la llista d'errors.

## 1. Crear l'endpoint serverless

**Opció A — des de GitHub (recomanada):** RunPod → Serverless → *New Endpoint* →
*GitHub Repo* → aquest repositori, branca `main`, *Dockerfile path*
`runpod/decrets-llm/Dockerfile`, *Build context* `runpod/decrets-llm`.

**Opció B — imatge pròpia:**
```bash
cd runpod/decrets-llm
docker build --platform linux/amd64 -t <usuari>/clio-decrets-llm:2 .
# amb els pesos dins la imatge (arrencada en fred més curta, imatge ~30 GB):
docker build --platform linux/amd64 --build-arg BAKE_MODEL=Qwen/Qwen3.8-27B-FP8 -t <usuari>/clio-decrets-llm:2-baked .
docker push <usuari>/clio-decrets-llm:2
```
La versió de vLLM es fixa amb `--build-arg VLLM_TAG=v0.30.0`.

### Pesos del model: Network Volume (recomanat)

Sense pesos a la imatge, cada arrencada en fred descarregaria ~31 GB. Crea un
**Network Volume** (RunPod → Storage, 60 GB, al mateix centre de dades que les
GPU) i associa'l a l'endpoint: el worker hi desa el model
(`/runpod-volume/huggingface`) la primera vegada i les arrencades següents
només el carreguen (~1-2 min). L'alternativa és `BAKE_MODEL` (vegeu més amunt).

### GPU

| GPU | Memòria | Configuració | Context |
|---|---|---|---|
| **A100 80 GB / H100** (recomanada) | 80 GB | defecte (`Qwen/Qwen3.8-27B-FP8`) | `MAX_MODEL_LEN=262144` (defecte) |
| L40S / A6000 / A40 | 48 GB | `MODEL_NAME=Qwen/Qwen3.5-9B`, `QUANTIZATION=fp8` | `MAX_MODEL_LEN=262144` |

Si poses una GPU més petita o un `MAX_MODEL_LEN` més baix, indica-ho a Clio amb
`RUNPOD_DECRETS_MAX_CONTEXT` (tokens) perquè no enviï més text del que hi cap.

### Configuració recomanada

| Paràmetre | Valor | Per què |
|---|---|---|
| GPU | **80 GB** (A100 80 GB, H100) | 27B en FP8 (~31 GB) + memòria cau KV per a 262K de context |
| **Active workers (min)** | **0** | Amb 1 o més, factura les 24 h encara que no facis res |
| Max workers | 1-2 | Un worker ja processa 16 decrets alhora (lots de vLLM) |
| Idle timeout | ~60 s | Un lot de decrets reutilitza el worker calent (sense tornar a arrencar) |
| Execution timeout | 1800 s | Clio també l'envia per feina |
| FlashBoot | Activat | Arrencades més ràpides |
| Network Volume | 60 GB | Pesos del model persistents |
| Variables d'entorn | cap d'obligatòria (`MODEL_NAME`, `MAX_MODEL_LEN`, `HF_TOKEN` opcionals) | Vegeu més avall |

Variables del worker:

| Variable | Defecte | |
|---|---|---|
| `MODEL_NAME` | `Qwen/Qwen3.8-27B-FP8` | Qualsevol model de Hugging Face que serveixi vLLM |
| `QUANTIZATION` | `fp8` | Quantització sobre la marxa (només models en BF16); buit = BF16 |
| `MAX_MODEL_LEN` | `262144` | Context màxim (tokens): el natiu de Qwen. Més baix només si la GPU no hi arriba |
| `MAX_CONCURRENCY` | `16` | Feines simultànies per worker (vLLM les agrupa) |
| `GPU_MEMORY_UTILIZATION` | `0.92` | |
| `TENSOR_PARALLEL_SIZE` | `1` | |
| `REASONING_PARSER` | `qwen3` | Separa el raonament; buit per a models sense |
| `VLLM_EXTRA_ARGS` | — | Arguments extra per a `vllm serve` |
| `HF_TOKEN` | — | Només per a models amb accés restringit |

## 2. Cost estimat

- GPU de 80 GB serverless ≈ **0,00076 $/s (A100) - 0,00116 $/s (H100) ≈ 2,7-4,2 $/h**
  (només mentre el worker és engegat).
- Un decret típic: ~6.000 tokens d'entrada i ~1.200 de sortida. Amb 16 feines alhora
  (lots de vLLM, prefix caching del prompt de sistema), un worker en fa
  **~300-500 per hora** → **~0,6-1,2 cèntims per decret**: 500 decrets ≈ 3-6 €.
- Una **anàlisi de personalitat** amb molt de context (p. ex. 600.000 caràcters ≈
  190.000 tokens) triga uns minuts: **~5-20 cèntims**.
- El **recreuament amb els plens** només envia el resum del decret i els candidats
  (~1.500 tokens): molt més barat.
- Més arrencada en fred (~1-3 min amb Network Volume; la primera vegada, uns
  minuts més per descarregar el model).
- Per abaratir els decrets: `MODEL_NAME=Qwen/Qwen3.5-9B` a 48 GB (~2-3× més barat,
  una mica menys de qualitat), mantenint els 262K de context.

## 3. Cal "aturar" el servidor perquè no cobri?

**No.** Amb *Active workers = 0* l'endpoint escala a zero sol quan la cua és
buida (després de l'*idle timeout*). Clio envia cada feina amb
`policy.executionTimeout` i `policy.ttl`, i la cancel·la (`/cancel`) si se supera
el temps d'espera (15 min per defecte, per absorbir una arrencada en fred).

## 4. Configurar Clio

```env
RUNPOD_DECRETS_ENDPOINT_ID=xyz789abc      # ID de l'endpoint d'aquest worker
RUNPOD_DECRETS_API_KEY=rpa_...            # clau amb accés a aquest endpoint (si és buida, RUNPOD_API_KEY)
RUNPOD_DECRETS_MODEL=Qwen/Qwen3.8-27B-FP8 # etiqueta que es desa a cada anàlisi (opcional)
# RUNPOD_DECRETS_MAX_CONTEXT=262144       # context del worker (MAX_MODEL_LEN), si l'has canviat
DECRETS_IA_CONCURRENCIA=6                 # decrets enviats alhora (1-32)
# DECRETS_IA_TIMEOUT_MIN=15               # espera màxima per feina (cua + arrencada + execució)
# DECRETS_IA_MAX_CHARS=                   # límit opcional del text del decret (per defecte, tot el que hi cap)
```

> **Error «HTTP 403 … you do not have permission to perform this action»:** la clau
> de RunPod està restringida a uns altres endpoints (p. ex. el de transcripcions).
> A RunPod → Settings → API Keys, crea una clau amb accés (*Read/Write* o
> restringida a l'endpoint de decrets) i posa-la a `RUNPOD_DECRETS_API_KEY`.

Sense RunPod configurat, Clio fa servir el proveïdor d'IA general
(`ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY` o Ollama) amb el text retallat. Els
**embeddings** dels decrets (cerca semàntica) continuen generant-se amb el model
d'embeddings habitual de Clio (`OLLAMA_EMBED_MODEL` / `OPENAI_EMBED_MODEL`).

## Contracte

Entrada:
```json
{ "input": {
    "messages": [{ "role": "system", "content": "…" }, { "role": "user", "content": "…" }],
    "max_tokens": 4096, "temperature": 0.2,
    "response_format": { "type": "json_object" }, "enable_thinking": false } }
```
Sortida:
```json
{ "content": "{\"categoria\": \"CONTRACTACIO\", …}", "reasoning": null,
  "usage": { "prompt_tokens": 6012, "completion_tokens": 1180 },
  "model": "Qwen/Qwen3.8-27B-FP8", "finish_reason": "stop", "max_model_len": 262144 }
```

Proves locals (amb GPU de 80 GB): `python handler.py --test_input "$(cat test_input.json)"`.
