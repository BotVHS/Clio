# Worker de RunPod per a l'anàlisi IA dels decrets

Model de llenguatge propi (autoallotjat a **RunPod Serverless**) per a la pestanya
**Decrets d'Alcaldia** dels espais municipals de Clio:

- **Anàlisi profunda de cada decret** (`lib/municipi-decrets-ia.ts`): categoria, imports,
  beneficiaris, procediment, fets, alertes (fraccionament, urgència…), rellevància
  política, preguntes de fiscalització…
- **Cerca IA** sobre tots els decrets (`lib/municipi-decrets-cerca.ts`): entén la
  pregunta, verifica els candidats un a un i en redacta la resposta amb xifres exactes.

```
Clio (NAS)                                         RunPod Serverless (GPU 48 GB)
──────────                                         ─────────────────────────────
cua de decrets (DECRETS_IA_CONCURRENCIA=6)
  POST /v2/{endpoint}/run  { messages, … }  ──▶   handler.py ──▶ vLLM (localhost)
  GET  /v2/{endpoint}/status/{id} cada 2 s  ◀──   { content, usage, model }
desa l'anàlisi + embedding (model d'embeddings habitual de Clio)
```

## Model

| | **Qwen/Qwen3.8-27B-FP8** (defecte) | Qwen/Qwen3.6-35B-A3B-FP8 (alternativa) |
|---|---|---|
| Arquitectura | Dens, 27B | MoE, 35B (3B actius) |
| Llicència | Apache-2.0 | Apache-2.0 |
| Context natiu | 262K (Clio en fa servir 131K) | 262K |
| Pesos | ~31 GB | ~37 GB |
| Qualitat (extracció, català) | La millor | Una mica inferior |
| Velocitat / cost | Bo | 2-3× més ràpid, més barat |

Qwen3 té el **raonament** (`<think>`) activat per defecte: Clio el desactiva
(`enable_thinking: false`) per a l'extracció JSON, que és més ràpida i barata, i
fa servir temperatura baixa (0,2-0,3). El worker treu qualsevol `<think>…</think>`
de la resposta. Per canviar de model només cal la variable `MODEL_NAME`.

## 1. Crear l'endpoint serverless

**Opció A — des de GitHub (recomanada):** RunPod → Serverless → *New Endpoint* →
*GitHub Repo* → aquest repositori, branca `main`, *Dockerfile path*
`runpod/decrets-llm/Dockerfile`, *Build context* `runpod/decrets-llm`.

**Opció B — imatge pròpia:**
```bash
cd runpod/decrets-llm
docker build --platform linux/amd64 -t <usuari>/clio-decrets-llm:1 .
# amb els pesos dins la imatge (arrencada en fred molt més curta, imatge ~45 GB):
docker build --platform linux/amd64 --build-arg BAKE_MODEL=Qwen/Qwen3.8-27B-FP8 -t <usuari>/clio-decrets-llm:1-baked .
docker push <usuari>/clio-decrets-llm:1
```
La versió de vLLM es fixa amb `--build-arg VLLM_TAG=v0.30.0`.

### Pesos del model: Network Volume (recomanat)

Sense pesos a la imatge, cada arrencada en fred descarregaria ~31 GB. Crea un
**Network Volume** (RunPod → Storage, 60 GB, al mateix centre de dades que les
GPU) i associa'l a l'endpoint: el worker hi desa el model
(`/runpod-volume/huggingface`) la primera vegada i les arrencades següents
només el carreguen (1-3 min). L'alternativa és `BAKE_MODEL` (vegeu més amunt).

### Configuració recomanada (cost mínim)

| Paràmetre | Valor | Per què |
|---|---|---|
| GPU | **48 GB** (L40S, A6000, A40) | 27B en FP8 (~31 GB) + memòria cau KV per a 131K de context |
| **Active workers (min)** | **0** | Amb 1 o més, factura les 24 h encara que no facis res |
| Max workers | 1-2 | Un worker ja processa 16 decrets alhora (lots de vLLM) |
| Idle timeout | ~60 s | Un lot de decrets reutilitza el worker calent (sense tornar a arrencar) |
| Execution timeout | 1800 s | Clio també l'envia per feina |
| FlashBoot | Activat | Arrencades més ràpides |
| Network Volume | 60 GB | Pesos del model persistents |
| Variables d'entorn | `MODEL_NAME`, `MAX_MODEL_LEN`, `HF_TOKEN` (opcional) | Vegeu més avall |

Variables del worker:

| Variable | Defecte | |
|---|---|---|
| `MODEL_NAME` | `Qwen/Qwen3.8-27B-FP8` | Qualsevol model de Hugging Face que serveixi vLLM |
| `MAX_MODEL_LEN` | `131072` | Context màxim (tokens). Més context = menys lots simultanis |
| `MAX_CONCURRENCY` | `16` | Feines simultànies per worker (vLLM les agrupa) |
| `GPU_MEMORY_UTILIZATION` | `0.92` | |
| `TENSOR_PARALLEL_SIZE` | `1` | 2 si fas servir 2 GPU de 24 GB |
| `REASONING_PARSER` | `qwen3` | Separa el raonament; buit per a models sense |
| `VLLM_EXTRA_ARGS` | — | Arguments extra per a `vllm serve` |
| `HF_TOKEN` | — | Només per a models amb accés restringit |

## 2. Cost estimat

- L40S serverless ≈ **0,0005 $/s ≈ 1,9 $/h** (només mentre el worker és engegat).
- Un decret típic: ~6.000 tokens d'entrada (text sencer + context del municipi)
  i ~1.200 de sortida.
- Amb 16 feines alhora (lots de vLLM, prefix caching del prompt de sistema), un
  worker analitza **~300-500 decrets/hora** → **~0,4-0,7 cèntims per decret**.
- **500 decrets ≈ 2-4 €**, més l'arrencada en fred (~1-3 min amb Network Volume,
  la primera vegada uns minuts més per descarregar el model).
- La cerca IA fa 3-12 crides curtes per consulta: cèntims de cèntim si el worker
  és calent; si està apagat, la primera consulta espera l'arrencada.

## 3. Cal "aturar" el servidor perquè no cobri?

**No.** Amb *Active workers = 0* l'endpoint escala a zero sol quan la cua és
buida (després de l'*idle timeout*). Clio envia cada feina amb
`policy.executionTimeout` i `policy.ttl`, i la cancel·la (`/cancel`) si se supera
el temps d'espera (15 min per defecte, per absorbir una arrencada en fred).

## 4. Configurar Clio

```env
RUNPOD_API_KEY=rpa_...                    # compartida amb els plens
RUNPOD_DECRETS_ENDPOINT_ID=xyz789abc      # ID de l'endpoint d'aquest worker
RUNPOD_DECRETS_MODEL=Qwen/Qwen3.8-27B-FP8 # etiqueta que es desa a cada anàlisi (opcional)
DECRETS_IA_CONCURRENCIA=6                 # decrets enviats alhora (1-32)
# DECRETS_IA_TIMEOUT_MIN=15               # espera màxima per feina (cua + arrencada + execució)
# DECRETS_IA_MAX_CHARS=300000             # text del decret enviat al model
```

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
  "model": "Qwen/Qwen3.8-27B-FP8", "finish_reason": "stop" }
```

Proves locals (amb GPU de 48 GB): `python handler.py --test_input "$(cat test_input.json)"`.
