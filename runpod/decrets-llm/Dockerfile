# Worker de RunPod Serverless per a l'anàlisi IA dels decrets d'alcaldia (Clio).
# vLLM (servidor OpenAI-compatible) + model Qwen/Qwen3.5-9B per defecte (FP8 sobre la
# marxa) amb el context natiu sencer (MAX_MODEL_LEN=262144) en una GPU de 48 GB (A40 / A6000).
# Més qualitat i més car (MODEL_NAME, GPU de 80 GB): Qwen/Qwen3.8-27B-FP8.
#
#   docker build --platform linux/amd64 -t <usuari>/clio-decrets-llm:2 .
#
# Aquesta branca porta els pesos DINS la imatge per defecte (BAKE_MODEL): així
# l'endpoint de RunPod construït des de GitHub (sense build-args) arrenca en fred
# sense descarregar res. Per a una imatge lleugera: --build-arg BAKE_MODEL=
# També arrenca vLLM en mode eager (ENFORCE_EAGER=1, sense compilació ni CUDA
# graphs) per escurçar-la més; ENFORCE_EAGER=0 a l'endpoint ho desactiva.
ARG VLLM_TAG=v0.30.0
FROM vllm/vllm-openai:${VLLM_TAG}

ENV PYTHONUNBUFFERED=1 \
    HF_HOME=/models/hf \
    HF_HUB_ENABLE_HF_TRANSFER=1 \
    VLLM_NO_USAGE_STATS=1 \
    ENFORCE_EAGER=1 \
    DO_NOT_TRACK=1

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pesos del model dins la imatge (~19 GB en BF16 per al 9B; la quantització FP8
# es fa en carregar-lo). Retalla l'arrencada en fred (no cal descarregar res), a
# canvi d'una imatge molt més gran. Ha de coincidir amb MODEL_NAME de l'endpoint;
# si no, el handler el descarrega a la primera arrencada al Network Volume
# (/runpod-volume) si n'hi ha, o a /models/hf. BAKE_MODEL="" = imatge lleugera.
ARG BAKE_MODEL="Qwen/Qwen3.5-9B"
RUN if [ -n "$BAKE_MODEL" ]; then \
      python3 -c "from huggingface_hub import snapshot_download; snapshot_download('${BAKE_MODEL}', allow_patterns=['*.json','*.safetensors','*.txt','*.model','*.jinja','*.py','*.tiktoken'])"; \
    fi

COPY handler.py .

# La imatge de vLLM arrenca el servidor OpenAI com a ENTRYPOINT: aquí l'arrenca
# handler.py com a subprocés (localhost) i RunPod hi parla a través del handler.
ENTRYPOINT []
CMD ["python3", "-u", "handler.py"]
