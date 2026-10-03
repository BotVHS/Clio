# Worker de RunPod Serverless per a l'anàlisi IA dels decrets d'alcaldia (Clio).
# vLLM (servidor OpenAI-compatible) + model Qwen/Qwen3.5-9B per defecte, servit
# en FP8 sobre la marxa (QUANTIZATION=fp8) en una GPU de 24 GB (L4, A5000, RTX 4090).
# Alternatives de més qualitat (MODEL_NAME, GPU de 48 GB): Qwen/Qwen3.8-27B-FP8,
# Qwen/Qwen3.6-35B-A3B-FP8.
#
#   docker build --platform linux/amd64 -t <usuari>/clio-decrets-llm:2 .
#   docker build --build-arg BAKE_MODEL=Qwen/Qwen3.5-9B ...   (pesos dins la imatge)
ARG VLLM_TAG=v0.30.0
FROM vllm/vllm-openai:${VLLM_TAG}

ENV PYTHONUNBUFFERED=1 \
    HF_HOME=/models/hf \
    HF_HUB_ENABLE_HF_TRANSFER=1 \
    VLLM_NO_USAGE_STATS=1 \
    DO_NOT_TRACK=1

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Opcional: pesos del model dins la imatge (~19 GB en BF16 per al 9B; la
# quantització FP8 es fa en carregar-lo). Retalla l'arrencada en fred
# (no cal descarregar res), a canvi d'una imatge molt més gran. Sense aquest
# argument, el model es descarrega a la primera arrencada al Network Volume
# (/runpod-volume) si n'hi ha, o a /models/hf.
ARG BAKE_MODEL=""
RUN if [ -n "$BAKE_MODEL" ]; then \
      python3 -c "from huggingface_hub import snapshot_download; snapshot_download('${BAKE_MODEL}', allow_patterns=['*.json','*.safetensors','*.txt','*.model','*.jinja','*.py','*.tiktoken'])"; \
    fi

COPY handler.py .

# La imatge de vLLM arrenca el servidor OpenAI com a ENTRYPOINT: aquí l'arrenca
# handler.py com a subprocés (localhost) i RunPod hi parla a través del handler.
ENTRYPOINT []
CMD ["python3", "-u", "handler.py"]
