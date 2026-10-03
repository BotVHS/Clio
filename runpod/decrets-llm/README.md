# Worker de RunPod per a l'anàlisi IA dels decrets

Model de llenguatge propi (autoallotjat a **RunPod Serverless**, Qwen3.5-9B amb 262K tokens de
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
Clio (NAS)                                         RunPod Serverless (GPU 48 GB)
──────────                                         ─────────────────────────────
cua de decrets (DECRETS_IA_CONCURRENCIA=16)
  POST /v2/{endpoint}/run  { messages, … }  ──▶   handler.py ──▶ vLLM (localhost)
  GET  /v2/{endpoint}/status/{id} cada 2 s  ◀──   { content, usage, model }
desa l'anàlisi + embedding (model d'embeddings habitual de Clio)
```

## Model

Per defecte, **Qwen/Qwen3.5-9B** en **FP8 sobre la marxa** amb el **context natiu sencer:
262.144 tokens ≈ 800.000 caràcters** (`MAX_MODEL_LEN=262144`), en una **GPU de 48 GB
A40 / A6000** (la de 48 GB més barata de RunPod).

Per què aquesta combinació:

- **Pensada per a milers de decrets**: el que compta és el cost per decret. Un 9B en
  FP8 genera molt de text per segon i, amb 32 feines alhora (lots de vLLM), la GPU
  no para: és la combinació més barata per decret que manté el context sencer.
- **Res no es retalla**: un decret llarg, o la fitxa d'un regidor amb tots els seus
  torns, anàlisis IA i documents, hi cap sencer. Clio calcula quant text pot
  enviar a partir del context del model (`RUNPOD_DECRETS_MAX_CONTEXT`, o el que
  informa el worker a cada resposta).
- **Memòria de sobres**: ~10 GB de pesos en FP8 + ~8,6 GB de memòria cau KV per a
  una petició de 262K (només 8 de les 32 capes tenen atenció completa): a 48 GB
  hi caben diverses peticions llargues alhora i moltes de curtes.
- **Prou capaç per a la feina**: l'anàlisi d'un decret és extracció estructurada i
  classificació amb un JSON fix; Clio ho reforça (vegeu més avall). Català inclòs
  (201 llengües). **Apache-2.0**.

| | **Qwen/Qwen3.5-9B** (defecte) | Qwen/Qwen3.8-27B-FP8 (més qualitat) |
|---|---|---|
| Arquitectura | Dens, 9B (FP8 sobre la marxa) | Dens, 27B (checkpoint FP8) |
| GPU per a 262K de context | **48 GB A40 / A6000 (1,22 $/h)** | 80 GB A100 (2,72 $/h) |
| Decrets per hora (estimació) | ~600-1.200 | ~300-500 |
| Cost per decret (estimació) | **~0,1-0,2 cèntims** | ~0,6-0,9 cèntims |
| Qualitat (extracció, català, perfils) | Bona | La millor |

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

> **Branca `claude/busy-wozniak-8e8yc5`:** el Dockerfile hi té
> `BAKE_MODEL=Qwen/Qwen3.5-9B` per defecte, de manera que un endpoint creat des de
> GitHub amb aquesta branca porta els pesos dins la imatge i no els descarrega en
> arrencar (no cal Network Volume). `MODEL_NAME` de l'endpoint ha de ser el mateix
> model; si és un altre, es descarrega com abans. També hi té `ENFORCE_EAGER=1`
> (vLLM no compila ni captura CUDA graphs en arrencar); `ENFORCE_EAGER=0` a
> l'endpoint ho desactiva.

### GPU

| GPU | Memòria | Configuració | Context |
|---|---|---|---|
| **A40 / A6000** (recomanada, 1,22 $/h) | 48 GB | defecte (`Qwen/Qwen3.5-9B`, FP8) | `MAX_MODEL_LEN=262144` (defecte) |
| A100 (2,72 $/h) | 80 GB | `MODEL_NAME=Qwen/Qwen3.8-27B-FP8` | `MAX_MODEL_LEN=262144` |
| RTX 4090 (1,10 $/h) | 24 GB | defecte + `MAX_MODEL_LEN=131072` | 131K (≈ 400.000 caràcters) |

Si poses una GPU més petita o un `MAX_MODEL_LEN` més baix, indica-ho a Clio amb
`RUNPOD_DECRETS_MAX_CONTEXT` (tokens) perquè no enviï més text del que hi cap.

### Configuració recomanada

| Paràmetre | Valor | Per què |
|---|---|---|
| GPU | **48 GB A40 / A6000** | 9B en FP8 + memòria cau KV per a 262K de context i molts decrets alhora |
| **Active workers (min)** | **0** | Amb 1 o més, factura les 24 h encara que no facis res |
| Max workers | 1-3 | Per a milers de decrets, 2-3 workers els fan en paral·lel (mateix cost per decret, menys temps) |
| Idle timeout | ~60 s | Un lot de decrets reutilitza el worker calent (sense tornar a arrencar) |
| Execution timeout | 1800 s | Clio també l'envia per feina |
| FlashBoot | Activat | Arrencades més ràpides |
| Network Volume | 40 GB | Pesos del model persistents |
| Variables d'entorn | cap d'obligatòria | Vegeu més avall |

Variables del worker:

| Variable | Defecte | |
|---|---|---|
| `MODEL_NAME` | `Qwen/Qwen3.5-9B` | Qualsevol model de Hugging Face que serveixi vLLM |
| `QUANTIZATION` | `fp8` | Quantització sobre la marxa (només models en BF16); buit = BF16 |
| `MAX_MODEL_LEN` | `262144` | Context màxim (tokens): el natiu de Qwen. Més baix només si la GPU no hi arriba |
| `MAX_CONCURRENCY` | `32` | Feines simultànies per worker (vLLM les agrupa) |
| `GPU_MEMORY_UTILIZATION` | `0.92` | |
| `TENSOR_PARALLEL_SIZE` | `1` | |
| `REASONING_PARSER` | `qwen3` | Separa el raonament; buit per a models sense |
| `ENFORCE_EAGER` | — (`1` a la branca amb el model a la imatge) | `1` = vLLM sense compilació ni CUDA graphs: arrencada en fred més curta, generació una mica més lenta |
| `VLLM_EXTRA_ARGS` | — | Arguments extra per a `vllm serve` |
| `HF_TOKEN` | — | Només per a models amb accés restringit |

### Endpoint d'alta qualitat per a les fitxes dels regidors (opcional)

L'anàlisi de personalitat d'un regidor es fa poques vegades i amb molt de context:
val la pena fer-la amb un model més gran. Es fa amb **un segon endpoint amb el mateix
worker** (mateix repositori i Dockerfile):

| Paràmetre | Valor |
|---|---|
| GPU | **80 GB** (A100) |
| Variables d'entorn | `MODEL_NAME=Qwen/Qwen3.8-27B-FP8` (el context ja és 262144 per defecte) |
| Active workers / Max workers | 0 / 1 |
| Network Volume | 60 GB (pot ser un altre o el mateix, amb prou espai) |

A Clio: `RUNPOD_PERFILS_ENDPOINT_ID` (i `RUNPOD_PERFILS_API_KEY` si la clau dels
decrets no hi té accés). A **Configuració → Model d'IA → Fitxes dels regidors**,
l'opció «Automàtic» ja el fa servir. Com que només s'engega quan s'analitza una
fitxa, el cost és per anàlisi: **~0,3-0,6 $** (arrencada en fred de 2-4 min per
carregar 31 GB + uns minuts d'anàlisi a 2,72 $/h). Sense aquest endpoint, les fitxes
fan servir Anthropic (si hi és) o el model dels decrets.

## 2. Cost estimat

Estimacions (preus de RunPod Serverless *flex*, octubre de 2026; el rendiment real
depèn de la llargada dels decrets):

- A40 / A6000 48 GB ≈ **1,22 $/h**, només mentre el worker és engegat.
- Un decret típic: ~6.000 tokens d'entrada i ~1.200 de sortida. Amb 32 feines
  alhora, un worker en fa **~600-1.200 per hora** → **~0,1-0,2 cèntims per decret**:
  - **1.000 decrets ≈ 1-2 €**
  - **10.000 decrets ≈ 10-20 €**
- Amb 2-3 workers (Max workers) es fan en paral·lel: el cost per decret és el
  mateix i triguen menys. Puja també `DECRETS_IA_CONCURRENCIA` a Clio (16 → 32).
- Una **anàlisi de personalitat** amb el model dels decrets: **~2-5 cèntims**; amb
  l'endpoint d'alta qualitat (vegeu més amunt), **~0,3-0,6 $**.
- El **recreuament amb els plens** només envia el resum del decret i els candidats
  (~1.500 tokens): molt més barat.
- Més arrencada en fred (~1-2 min amb Network Volume; la primera vegada, uns
  minuts més per descarregar el model).
- Amb `Qwen/Qwen3.8-27B-FP8` a 80 GB, la qualitat és més alta però el cost per
  decret és ~5 vegades més alt.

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
# RUNPOD_DECRETS_MAX_CONTEXT=262144       # context del worker (MAX_MODEL_LEN), si l'has canviat
DECRETS_IA_CONCURRENCIA=16                # decrets enviats alhora (1-32)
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
  "model": "Qwen/Qwen3.5-9B", "finish_reason": "stop", "max_model_len": 262144 }
```

Proves locals (amb GPU de 48 GB): `python handler.py --test_input "$(cat test_input.json)"`.
