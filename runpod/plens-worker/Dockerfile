# Worker de RunPod Serverless per a la transcripció de plens (Clio).
# WhisperX: Whisper large-v3 + alineació + diarització (pyannote).
FROM nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/models/hf \
    TORCH_HOME=/models/torch

RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-pip ffmpeg git ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/bin/python

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Models dins la imatge: evita descarregar ~3 GB a cada arrencada en fred
# (menys temps facturat). La diarització (pyannote) necessita HF_TOKEN i es
# descarrega a la primera execució de cada worker.
ARG WHISPER_MODEL=large-v3
RUN python -c "import whisperx; whisperx.load_model('${WHISPER_MODEL}', 'cpu', compute_type='int8')"
# Models d'alineació de català i castellà (opcionals: si fallen, es baixen en executar)
RUN python -c "import whisperx; whisperx.load_align_model(language_code='ca', device='cpu')" || true
RUN python -c "import whisperx; whisperx.load_align_model(language_code='es', device='cpu')" || true

COPY handler.py .

CMD ["python", "-u", "handler.py"]
