# On-the-Fly Translation Research & Implementation Notes (`cca-ui` + `biodiv-translate`)

> Summary of the translation architecture research, evaluated alternatives (with reasons for adoption or rejection), implementation across `cca-ui` and `biodiv-translate`, CPU benchmarks, and open considerations.

---

## 1. Background & Problem Statement

In `cca-ui` and `biodiv-cca`, translations exist in two separate layers:

1. **Static UI strings** — Managed via `next-translate` (`locales/en/*.json`, `locales/hi/*.json`).
2. **Dynamic CMS & CCA content**:
   - **`CCATemplate` (multilingual in MongoDB):** Stores `translations` maps keyed by locale (`"en"`, `"hi"`) for template metadata, field labels/questions, and option labels.
   - **`CCAData` (single-language user input in MongoDB):** Free-text values (`TEXT`, `RICHTEXT`, `TEXT_AREA`) are saved as a single raw string in whatever language the contributor entered, with no built-in multilingual storage or translation logic in `biodiv-cca`.
   - **CMS entities (Home gallery, mini-gallery, announcements, pages):** Often missing translations for one of the configured locales (`en` ID `205`, `hi` ID `206`).

**Goal:** Provide **on-the-fly bidirectional (`en ↔ hi`) translation** for missing dynamic/CCA values **without mutating the database**, running **CPU-only** with low latency and no paid per-character API dependency.

---

## 2. Options Evaluated (What We Chose vs. What We Rejected)

| Option | Status | Why Chosen / Why Not Chosen |
|---|---|---|
| **Browser native translation** (Chrome/Edge/Safari "Translate page") | **Rejected** | Mutates React-owned DOM text nodes directly, risking React reconciliation crashes (`NotFoundError` on `removeChild`/`insertBefore`) during Chakra UI menus, `react-select`, tabs, or route transitions; cannot be triggered programmatically from `LanguageSwitcher`. |
| **Cloud Translation APIs** (Azure Translator `F0` / Google Cloud Translation) | **Deferred** | Strong cold-start speed (~100–300 ms) and generous free tiers (Azure F0: 2M chars/month with `textType=html`; Google: 500k chars/month, then $20/1M chars), but deferred in favor of a zero-cost, self-hosted solution without external billing/quota exposure. |
| **`bodhan-ai/indic-translate`** (~7.94B / ~8B params) | **Rejected** | Much stronger long-document quality, but ~40× larger than 200M (~15–16 GB in `fp16`/`bf16`), making it unviable for CPU-only on-the-fly serving. |
| **`Helsinki-NLP/opus-mt-en-hi` / `argostranslate`** (~76M params, ~50–100 MB INT8) | **Rejected** | Very small footprint and fast on CPU, but noticeably weaker Hindi quality on long, domain-specific `CCA` `RICHTEXT` paragraphs compared to IndicTrans2. |
| **Rewriting the inference server in Rust** | **Rejected** | Over 95% of request latency is Transformer matrix multiplication inside C++ CPU kernels, not FastAPI/Python glue. Rewriting in Rust would not meaningfully speed up inference and would require re-implementing `IndicTransToolkit` (`IndicProcessor`). |
| **Database backfill of `CCAData`** | **Deferred** | Explored the first 5 `CCAData` records (all `shortName: "Long"`, English-only, 0 Hindi translations), but kept DB writes out of scope while focusing on stateless on-the-fly translation. |
| **Self-hosted `IndicTrans2` 200M + PyTorch `qint8`** | **Replaced by CT2** | Worked on CPU after pinning `transformers==4.46.3` (`use_cache=True`) and `num_beams=1`, but carried a `1.1 GB` checkpoint per direction and slower CPU load/inference (`1.98s` load, `0.98s` for 5 sentences). |
| **Self-hosted `IndicTrans2` 200M + CTranslate2 `int8`** | **Chosen** | Same 200M IndicTrans2 Hindi quality with ~5.4× smaller weights on disk (`205 MB` `model.bin`), ~11.6× faster startup load (`0.17s`), and ~3.6× faster CPU batch inference (`0.27s`). |

---

## 3. Architecture & Repository Separation

The translation layer was initially prototyped on the `translation` branch (`a7c7c4d`) inside `cca-ui/services/indictrans2/`. After pulling `origin/master` (`1072c68`, Next.js 16 upgrade) and applying the changes cleanly, the Python microservice was separated into its own standalone repository:

- **`biodiv-translate`** (`/home/arunbala.balasubramani/biodiv/biodiv-translate`, `master` commit `f838039` + CTranslate2 updates):
  - [app.py](file:///home/arunbala.balasubramani/biodiv/biodiv-translate/app.py): FastAPI service exposing `GET /health` and `POST /translate`.
  - [requirements.txt](file:///home/arunbala.balasubramani/biodiv/biodiv-translate/requirements.txt): Pinned `transformers==4.46.3` (required by `IndicTransToolkit`), `ctranslate2>=4.5.0` (`4.9.3` installed), CPU `torch`, `fastapi`, `beautifulsoup4`.
  - [Dockerfile](file:///home/arunbala.balasubramani/biodiv/biodiv-translate/Dockerfile), [.env.example](file:///home/arunbala.balasubramani/biodiv/biodiv-translate/.env.example), [README.md](file:///home/arunbala.balasubramani/biodiv/biodiv-translate/README.md).
- **`cca-ui`** (`/home/arunbala.balasubramani/biodiv/cca-ui`):
  - Communicates with `biodiv-translate` strictly over HTTP via `INDICTRANS_URL` (e.g. `http://127.0.0.1:8000`) and `INDICTRANS_TIMEOUT_MS` configured in `.env.local` (documented in [README.md](file:///home/arunbala.balasubramani/biodiv/cca-ui/README.md)).

---

## 4. What Was Implemented

### A. `biodiv-translate` Service (`app.py`)
1. **Custom CTranslate2 `int8` Exporter (`_export_indictrans_to_ct2`):**
   - `ct2-transformers-converter` raises `ValueError: No conversion is registered for the model configuration IndicTransConfig`.
   - `_export_indictrans_to_ct2` maps `IndicTransForConditionalGeneration` onto `ctranslate2.specs.TransformerSpec` (using `BartLoader` helpers, `embed_positions.weights[2:]`, `layernorm_embedding`, and separate `src_encoder`/`tgt_encoder` vocabularies), runs `spec.validate()` + `spec.optimize(quantization="int8")`, caches the converted model under `.cache/ct2/<model>-<quantization>/`, and frees the temporary PyTorch model.
   - `INDICTRANS_BACKEND=pytorch` remains available as a fallback.
2. **CPU Performance & Batching:**
   - Pins `CPU_THREADS` (`min(4, cpu_count)`), uses `NUM_BEAMS=1`, splits paragraphs at sentence boundaries (`SENTENCE_SPLIT_RE`), sorts misses by length before batching (`BATCH_SIZE=16`), and caps decoding length dynamically (`min(MAX_NEW_TOKENS, max(32, max_input_len * 2 + 16))`).
3. **HTML Preservation & Filtering:**
   - Uses `BeautifulSoup` (`is_html=true`) to extract and replace only visible text nodes while skipping `script`, `style`, `code`, `pre`, `noscript`, `translate="no"`, `class="notranslate"`, URLs, and numeric-only strings.
4. **Persistent Sentence Cache:**
   - Stores sentence-level translations in SQLite (`.cache/translations.db`, WAL mode) keyed by `(src_tag, tgt_tag, sha256(sentence))` so repeated requests and restarts stay instant.

### B. `cca-ui` Next.js Integration
1. **Bidirectional Script Detection** ([translate-script.ts](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/utils/translate-script.ts)):
   - `alreadyInTargetScript` and `inferSourceLang` inspect visible text (with HTML tags stripped).
   - When `targetLang === "en"`, English/ASCII/numeric strings are skipped with zero backend calls; strings containing Devanagari (`[\u0900-\u097F]`) infer `sourceLang = "hi"` and translate `hi → en`.
   - When `targetLang === "hi"`, strings already containing Devanagari are skipped; Latin/English strings translate `en → hi`.
2. **Server-Side Translation Layer** ([translate.server.ts](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/utils/translate.server.ts)):
   - `translateBatch` chunks requests sequentially (plain items in batches of 20, HTML items in batches of 3) to avoid CPU contention, caches responses in `memory-cache` for 24 hours, and fails open to the source text on errors/timeouts.
   - Integrated into SSR `getServerSideProps` for:
     - Home page ([index.tsx](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/pages/index.tsx)) via `translateHomeInfo`
     - CCA Data Show ([data/show/[responseId].tsx](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/pages/data/show/%5BresponseId%5D.tsx)) via `translateDataShowProps`
     - CMS Page Show ([page/show/[pageId].tsx](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/pages/page/show/%5BpageId%5D.tsx)) via `translatePageData`
3. **Client-Side Deferred Translation:**
   - API route ([translate.ts](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/pages/api/translate.ts)) limits payloads (`max 50 items`, `80,000 chars`, `180s` timeout) and forwards to `translateBatch`.
   - Hook ([use-on-the-fly-translate.ts](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/hooks/use-on-the-fly-translate.ts)) queues client requests serially with an in-memory map cache and upgrades text in place without touching React DOM nodes manually.
   - Used for missing announcement translations ([announcements/index.tsx](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/components/@core/announcements/index.tsx)) and uncached `RICHTEXT`/`TEXT_AREA` fields longer than 300 chars in `data/show` ([field-show.tsx](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/components/pages/data/edit/field-show.tsx), [accordian.tsx](file:///home/arunbala.balasubramani/biodiv/cca-ui/src/components/pages/data/show/body/accordian.tsx)).

---

## 5. Observed Sizes & Benchmarks (CPU-Only)

### Model Footprints & Parameters
| Model | Direction | Exact Parameters | PyTorch `safetensors` | CTranslate2 `int8` `model.bin` |
|---|---|---|---|---|
| `ai4bharat/indictrans2-en-indic-dist-200M` | `en → hi` | **211,776,512** (~211.78M) | ~1.1 GB | **`205 MB`** (`210 MB` dir) |
| `ai4bharat/indictrans2-indic-en-dist-200M` | `hi → en` | **211,780,608** (~211.78M) | ~1.1 GB | **`205 MB`** (`210 MB` dir) |
| **Combined** | `en ↔ hi` | **423,557,120** (~423.56M) | — | **`410 MB`** (`420 MB` total in `.cache/ct2/`) |

### Measured CPU Latency
- **5-sentence `en → hi` benchmark:**
  - PyTorch dynamic `qint8`: `1.98s` load, `0.98s` translate
  - CTranslate2 `int8`: **`0.17s`** load, **`0.27s`** translate
- **End-to-end via `http://localhost:3000/api/translate`:**
  - Warm uncached `en → hi` plain sentence: **`0.15s`**
  - Warm uncached `hi → en` HTML snippet (`isHtml: true`): **`0.07s`**
  - First-ever `hi → en` call (included HF download + CT2 conversion + load): `36.52s`

---

## 6. Known Limitations & Remaining Work

1. **Gated Hugging Face models:** Each `ai4bharat/indictrans2-*` direction requires accepting the model license on Hugging Face and authenticating (`HF_TOKEN` or `huggingface-cli login`) before first download.
2. **Inline HTML splitting:** `BeautifulSoup` translates each text node independently when inline tags (e.g., `<strong>`) break up a sentence, which can occasionally yield fragmented phrasing across inline tags.
3. **`indic-indic` untested:** `en-indic` and `indic-en` have been converted and verified live; `indic-indic` uses the same architecture path but has not been downloaded or tested yet.
4. **Git state:** Changes in both `cca-ui` (on `master`) and the CTranslate2 updates in `biodiv-translate` are currently uncommitted/staged for review before creating feature branches/PRs.
