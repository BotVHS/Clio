# Worker de RunPod per a l'anàlisi IA dels decrets

Model de llenguatge propi (autoallotjat a **RunPod Serverless**, Qwen3.5-9B per defecte) per a la pestanya
**Decrets d'Alcaldia** dels espais municipals de Clio:

- **Anàlisi profunda de cada decret** (`lib/municipi-decrets-ia.ts`): categoria, imports,
  beneficiaris, procediment, fets, alertes (fraccionament, urgència…), rellevància
  política, preguntes de fiscalització…
- **Cerca IA** sobre tots els decrets (`lib/municipi-decrets-cerca.ts`): entén la
  pregunta, verifica els candidats un a un i en redacta la resposta amb xifres exactes.

```
Clio (NAS)                                         RunPod Serverless (GPU 24 GB)
──────────                                         ─────────────────────────────
cua de decrets (DECRETS_IA_CONCURRENCIA=6)
  POST /v2/{endpoint}/run  { messages, … }  ──▶   handler.py ──▶ vLLM (localhost)
  GET  /v2/{endpoint}/status/{id} cada 2 s  ◀──   { content, usage, model }
desa l'anàlisi + embedding (model d'embeddings habitual de Clio)
```

## Model

Per defecte, **Qwen/Qwen3.5-9B** servit en **FP8 sobre la marxa** (`--quantization fp8`).

Per què aquest model:

- **Prou capaç per a la feina**: l'anàlisi d'un decret és sobretot extracció
  estructurada (imports, beneficiaris, procediment, dates) i classificació, amb
  un JSON de sortida fix. Un model dens de 9B de la família Qwen3.5 ho fa bé si
  el prompt és explícit; Clio ho reforça (vegeu més avall).
- **Català**: entrenat en 201 llengües, català inclòs.
- **Context llarg**: 262K tokens natius; amb 64K (defecte) ja hi caben decrets
  molt llargs i el context del municipi (decrets anteriors, acords del ple i
  compromisos candidats).
- **Llicència Apache-2.0** (ús comercial i autoallotjament sense restriccions).
- **Cost**: cap en una GPU de 24 GB (la meitat de preu que una de 48 GB) i, amb
  FP8, li queda memòria per a la memòria cau KV i per processar molts decrets
  alhora.

| | **Qwen/Qwen3.5-9B** (defecte) | Qwen/Qwen3.8-27B-FP8 (alternativa) | Qwen/Qwen3.6-35B-A3B-FP8 (alternativa) |
|---|---|---|---|
| Arquitectura | Dens, 9B | Dens, 27B | MoE, 35B (3B actius) |
| Llicència | Apache-2.0 | Apache-2.0 | Apache-2.0 |
| Context natiu | 262K (Clio en fa servir 64K) | 262K | 262K |
| Pesos | ~19 GB BF16 → ~10 GB en FP8 | ~31 GB | ~37 GB |
| GPU mínima | **24 GB** (L4, A5000, RTX 4090) | 48 GB | 48 GB |
| Qualitat (extracció, català) | Bona | La millor | Molt bona |
| Cost | El més baix | ~2-3× | ~1,5-2× |

Per canviar de model només cal `MODEL_NAME` (i una GPU de 48 GB per als
alternatius). Els checkpoints ja quantitzats (`…-FP8`, AWQ, GPTQ) no reben
`--quantization`: el worker ho detecta pel nom.

### Raonament i sortida JSON

Qwen3.5 té el **raonament** (`<think>`) activat per defecte: Clio el desactiva
(`chat_template_kwargs.enable_thinking: false`) per a l'extracció JSON, que és
més ràpida i barata. Com que un 9B és més fràgil que un 27B, l'extracció està
reforçada:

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
docker build --platform linux/amd64 --build-arg BAKE_MODEL=Qwen/Qwen3.5-9B -t <usuari>/clio-decrets-llm:2-baked .
docker push <usuari>/clio-decrets-llm:2
```
La versió de vLLM es fixa amb `--build-arg VLLM_TAG=v0.30.0`.

### Pesos del model: Network Volume (recomanat)

Sense pesos a la imatge, cada arrencada en fred descarregaria ~19 GB. Crea un
**Network Volume** (RunPod → Storage, 40 GB, al mateix centre de dades que les
GPU) i associa'l a l'endpoint: el worker hi desa el model
(`/runpod-volume/huggingface`) la primera vegada i les arrencades següents
només el carreguen (~1-2 min). L'alternativa és `BAKE_MODEL` (vegeu més amunt).

### GPU

| GPU | Memòria | Configuració | Context |
|---|---|---|---|
| **L4 / A5000 / RTX 4090** (recomanada) | 24 GB | `QUANTIZATION=fp8` (defecte) | `MAX_MODEL_LEN=65536` (defecte) |
| L40S / A6000 / A40 | 48 GB | `QUANTIZATION=` (buit, BF16) | fins a `MAX_MODEL_LEN=262144` |
| L40S / A6000 / A40 | 48 GB | `MODEL_NAME=Qwen/Qwen3.8-27B-FP8` | 131072 |

### Configuració recomanada (cost mínim)

| Paràmetre | Valor | Per què |
|---|---|---|
| GPU | **24 GB** (L4, A5000, RTX 4090) | 9B en FP8 (~10 GB) + memòria cau KV per a 64K de context |
| **Active workers (min)** | **0** | Amb 1 o més, factura les 24 h encara que no facis res |
| Max workers | 1-2 | Un worker ja processa 16 decrets alhora (lots de vLLM) |
| Idle timeout | ~60 s | Un lot de decrets reutilitza el worker calent (sense tornar a arrencar) |
| Execution timeout | 1800 s | Clio també l'envia per feina |
| FlashBoot | Activat | Arrencades més ràpides |
| Network Volume | 40 GB | Pesos del model persistents |
| Variables d'entorn | `MODEL_NAME`, `QUANTIZATION`, `MAX_MODEL_LEN`, `HF_TOKEN` (opcional) | Vegeu més avall |

Variables del worker:

| Variable | Defecte | |
|---|---|---|
| `MODEL_NAME` | `Qwen/Qwen3.5-9B` | Qualsevol model de Hugging Face que serveixi vLLM |
| `QUANTIZATION` | `fp8` | Quantització sobre la marxa; buit = BF16 (GPU de 48 GB) |
| `MAX_MODEL_LEN` | `65536` | Context màxim (tokens), fins a 262144 en GPU grans. Més context = menys lots simultanis |
| `MAX_CONCURRENCY` | `16` | Feines simultànies per worker (vLLM les agrupa) |
| `GPU_MEMORY_UTILIZATION` | `0.92` | |
| `TENSOR_PARALLEL_SIZE` | `1` | |
| `REASONING_PARSER` | `qwen3` | Separa el raonament; buit per a models sense |
| `VLLM_EXTRA_ARGS` | — | Arguments extra per a `vllm serve` |
| `HF_TOKEN` | — | Només per a models amb accés restringit |

## 2. Cost estimat

- GPU de 24 GB serverless ≈ **0,00019-0,00031 $/s ≈ 0,7-1,1 $/h** (només mentre
  el worker és engegat).
- Un decret típic: ~6.000 tokens d'entrada (text sencer + context del municipi +
  acords i compromisos candidats) i ~1.200 de sortida.
- Amb 16 feines alhora (lots de vLLM, prefix caching del prompt de sistema), un
  worker analitza **~400-700 decrets/hora** → **~0,1-0,3 cèntims per decret**.
- **Centenars de decrets queden molt per sota d'1-2 €** (500 decrets ≈ 0,5-1,5 €),
  més l'arrencada en fred (~1-2 min amb Network Volume; la primera vegada uns
  minuts més per descarregar el model).
- El **recreuament amb els plens** (`POST /decrets/ia {recreuar: true}`) és encara
  més barat: només envia el resum del decret i els candidats (~1.500 tokens).
- La cerca IA fa 3-12 crides curtes per consulta: cèntims de cèntim si el worker
  és calent; si està apagat, la primera consulta espera l'arrencada.

## 3. Cal "aturar" el servidor perquè no cobri?

**No.** Amb *Active workers = 0* l'endpoint escala a zero sol quan la cua és
buida (després de l'*idle timeout*). Clio envia cada feina amb
`policy.executionTimeout` i `policy.ttl`, i la cancel·la (`/cancel`) si se supera
el temps d'espera (15 min per defecte, per absorbir una arrencada en fred).

## 4. Configurar Clio

```env
RUNPOD_DECRETS_ENDPOINT_ID=xyz789abc      # ID de l'endpoint d'aquest worker
RUNPOD_DECRETS_API_KEY=rpa_...            # clau amb accés a aquest endpoint (si és buida, RUNPOD_API_KEY)
RUNPOD_DECRETS_MODEL=Qwen/Qwen3.5-9B     # etiqueta que es desa a cada anàlisi (opcional)
DECRETS_IA_CONCURRENCIA=6                 # decrets enviats alhora (1-32)
# DECRETS_IA_TIMEOUT_MIN=15               # espera màxima per feina (cua + arrencada + execució)
# DECRETS_IA_MAX_CHARS=160000             # text del decret enviat al model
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
  "model": "Qwen/Qwen3.5-9B", "finish_reason": "stop" }
```

Proves locals (amb GPU de 24 GB): `python handler.py --test_input "$(cat test_input.json)"`.
