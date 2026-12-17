# Self-Hosted IndicTrans2 Service (Localhost Setup)

FastAPI microservice exposing `POST /translate` and `GET /health` for `cca-ui`'s on-the-fly translation fallback.

## Option A: Local Python virtual environment

Requires `python3-venv` and `pip` (on Ubuntu: `sudo apt-get install -y python3-venv python3-pip`):

```bash
cd services/indictrans2
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000
```

## Option B: Docker

```bash
cd services/indictrans2
docker build -t cca-indictrans2 .
docker run --rm -p 127.0.0.1:8000:8000 cca-indictrans2
```

## Configuration

- `HF_TOKEN`: **Required for gated IndicTrans2 models** (`ai4bharat/indictrans2-*`). Accept the license on Hugging Face (e.g. `https://huggingface.co/ai4bharat/indictrans2-en-indic-dist-200M`) and export `HF_TOKEN=hf_...` (or run `.venv/bin/huggingface-cli login`) before starting `uvicorn`.
- `INDICTRANS_EN_INDIC_MODEL`: default `ai4bharat/indictrans2-en-indic-dist-200M`
- `INDICTRANS_INDIC_EN_MODEL`: default `ai4bharat/indictrans2-indic-en-dist-200M`
- `INDICTRANS_INDIC_INDIC_MODEL`: default `ai4bharat/indictrans2-indic-indic-dist-200M`
- `INDICTRANS_DEVICE`: `cuda` if available, else `cpu`
- `INDICTRANS_CPU_THREADS`: default `min(4, cpu_count)` on CPU
- `INDICTRANS_CPU_INT8`: `1` (default, enables dynamic INT8 quantization on CPU) or `0`
- `INDICTRANS_NUM_BEAMS`: default `1`
- `INDICTRANS_BATCH_SIZE`: default `16`
- `INDICTRANS_MAX_NEW_TOKENS`: default `256`
- `INDICTRANS_CACHE_DB`: default `services/indictrans2/.cache/translations.db` (persistent SQLite sentence cache)

Point `cca-ui` to it via `.env.local`:

```env
INDICTRANS_URL=http://127.0.0.1:8000
```
