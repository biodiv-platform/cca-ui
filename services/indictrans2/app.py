from __future__ import annotations

import hashlib
import logging
import os
import re
import sqlite3
import threading
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import torch
from bs4 import BeautifulSoup, Comment, NavigableString
from fastapi import FastAPI, HTTPException
from IndicTransToolkit import IndicProcessor
from pydantic import BaseModel, Field
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("indictrans2-service")

LANG_MAP: Dict[str, str] = {
    "en": "eng_Latn",
    "hi": "hin_Deva",
    "ta": "tam_Taml",
    "te": "tel_Telu",
    "kn": "kan_Knda",
    "ml": "mal_Mlym",
    "mr": "mar_Deva",
    "bn": "ben_Beng",
    "gu": "guj_Gujr",
    "pa": "pan_Guru",
    "or": "ory_Orya",
    "as": "asm_Beng",
    "ur": "urd_Arab",
}

DEFAULT_MODELS = {
    "en-indic": os.getenv("INDICTRANS_EN_INDIC_MODEL", "ai4bharat/indictrans2-en-indic-dist-200M"),
    "indic-en": os.getenv("INDICTRANS_INDIC_EN_MODEL", "ai4bharat/indictrans2-indic-en-dist-200M"),
    "indic-indic": os.getenv(
        "INDICTRANS_INDIC_INDIC_MODEL", "ai4bharat/indictrans2-indic-indic-dist-200M"
    ),
}

BATCH_SIZE = int(os.getenv("INDICTRANS_BATCH_SIZE", "16"))
MAX_NEW_TOKENS = int(os.getenv("INDICTRANS_MAX_NEW_TOKENS", "256"))
NUM_BEAMS = int(os.getenv("INDICTRANS_NUM_BEAMS", "1"))
DEVICE = os.getenv("INDICTRANS_DEVICE", "cuda" if torch.cuda.is_available() else "cpu")
CPU_THREADS = int(os.getenv("INDICTRANS_CPU_THREADS", str(min(4, os.cpu_count() or 4))))
ENABLE_CPU_INT8 = os.getenv("INDICTRANS_CPU_INT8", "1") != "0"
CACHE_DB_PATH = Path(
    os.getenv(
        "INDICTRANS_CACHE_DB",
        str(Path(__file__).resolve().parent / ".cache" / "translations.db"),
    )
)

if DEVICE == "cpu" and CPU_THREADS > 0:
    torch.set_num_threads(CPU_THREADS)

SKIP_TAGS = {"script", "style", "code", "pre", "noscript"}
URL_OR_NUMERIC_RE = re.compile(r"^(?:https?://\S+|[\d\s.,:/%+-]+)$", re.IGNORECASE)
SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।])\s+")

app = FastAPI(title="Self-hosted IndicTrans2 Service", version="1.1.0")

_processor = IndicProcessor(inference=True)
_model_lock = threading.Lock()
_loaded_models: Dict[str, Tuple[AutoTokenizer, torch.nn.Module]] = {}
_cache_lock = threading.Lock()


def _init_cache_db() -> sqlite3.Connection:
    CACHE_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(CACHE_DB_PATH), check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS sentence_cache (
            cache_key TEXT PRIMARY KEY,
            translated TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


_cache_conn = _init_cache_db()


def _sentence_key(src_tag: str, tgt_tag: str, sentence: str) -> str:
    digest = hashlib.sha256(sentence.encode("utf-8")).hexdigest()
    return f"{src_tag}:{tgt_tag}:{digest}"


def _cache_get_many(keys: List[str]) -> Dict[str, str]:
    if not keys:
        return {}
    unique_keys = list(dict.fromkeys(keys))
    found: Dict[str, str] = {}
    with _cache_lock:
        for offset in range(0, len(unique_keys), 500):
            chunk = unique_keys[offset : offset + 500]
            placeholders = ",".join("?" for _ in chunk)
            rows = _cache_conn.execute(
                f"SELECT cache_key, translated FROM sentence_cache WHERE cache_key IN ({placeholders})",
                chunk,
            ).fetchall()
            for k, v in rows:
                found[k] = v
    return found


def _cache_put_many(items: List[Tuple[str, str]]) -> None:
    if not items:
        return
    with _cache_lock:
        _cache_conn.executemany(
            "INSERT OR REPLACE INTO sentence_cache (cache_key, translated) VALUES (?, ?)",
            items,
        )
        _cache_conn.commit()


class TranslateRequest(BaseModel):
    texts: List[str] = Field(default_factory=list, max_length=100)
    source: str = "en"
    target: str = "hi"
    is_html: bool = False


class TranslateResponse(BaseModel):
    translations: List[str]
    model: str


def _resolve_lang(code: str) -> str:
    if "_" in code:
        return code
    resolved = LANG_MAP.get(code.lower())
    if not resolved:
        raise HTTPException(status_code=400, detail=f"Unsupported language code: {code}")
    return resolved


def _select_direction(src_tag: str, tgt_tag: str) -> str:
    if src_tag == "eng_Latn" and tgt_tag != "eng_Latn":
        return "en-indic"
    if src_tag != "eng_Latn" and tgt_tag == "eng_Latn":
        return "indic-en"
    return "indic-indic"


def _get_model(direction: str) -> Tuple[AutoTokenizer, torch.nn.Module, str]:
    model_name = DEFAULT_MODELS[direction]
    if model_name in _loaded_models:
        tok, mdl = _loaded_models[model_name]
        return tok, mdl, model_name

    with _model_lock:
        if model_name in _loaded_models:
            tok, mdl = _loaded_models[model_name]
            return tok, mdl, model_name

        logger.info("Loading IndicTrans2 model %s on %s", model_name, DEVICE)
        dtype = torch.float16 if DEVICE.startswith("cuda") else torch.float32
        tokenizer = AutoTokenizer.from_pretrained(model_name, trust_remote_code=True)
        model = AutoModelForSeq2SeqLM.from_pretrained(
            model_name,
            trust_remote_code=True,
            torch_dtype=dtype,
        ).to(DEVICE)
        model.eval()
        if DEVICE == "cpu" and ENABLE_CPU_INT8:
            logger.info("Applying dynamic INT8 quantization (threads=%d)", CPU_THREADS)
            model = torch.ao.quantization.quantize_dynamic(
                model, {torch.nn.Linear}, dtype=torch.qint8
            )
        _loaded_models[model_name] = (tokenizer, model)
        return tokenizer, model, model_name


def _should_skip_text(text: str) -> bool:
    stripped = text.strip()
    return not stripped or bool(URL_OR_NUMERIC_RE.match(stripped))


def _translate_plain_batch(
    texts: List[str], src_tag: str, tgt_tag: str
) -> Tuple[List[str], str]:
    direction = _select_direction(src_tag, tgt_tag)
    model_name = DEFAULT_MODELS[direction]

    # Split each non-skipped string into sentences so long paragraphs stay under token limits.
    sentence_pool: List[str] = []
    item_slices: List[Optional[Tuple[int, int]]] = []

    for text in texts:
        if _should_skip_text(text):
            item_slices.append(None)
            continue
        parts = [p for p in SENTENCE_SPLIT_RE.split(text.strip()) if p]
        if not parts:
            item_slices.append(None)
            continue
        start = len(sentence_pool)
        sentence_pool.extend(parts)
        item_slices.append((start, len(sentence_pool)))

    if not sentence_pool:
        return texts, model_name

    keys = [_sentence_key(src_tag, tgt_tag, s) for s in sentence_pool]
    cached_map = _cache_get_many(keys)

    translated_pool: List[str] = [""] * len(sentence_pool)
    miss_indices_by_sent: Dict[str, List[int]] = {}

    for idx, (sent, key) in enumerate(zip(sentence_pool, keys)):
        cached_val = cached_map.get(key)
        if cached_val is not None:
            translated_pool[idx] = cached_val
        else:
            miss_indices_by_sent.setdefault(sent, []).append(idx)

    if miss_indices_by_sent:
        tokenizer, model, model_name = _get_model(direction)
        unique_misses = list(miss_indices_by_sent.keys())
        # Process shorter sentences together so one long sentence doesn't pad the whole batch.
        sorted_misses = sorted(unique_misses, key=len)
        new_cache_entries: List[Tuple[str, str]] = []

        for i in range(0, len(sorted_misses), BATCH_SIZE):
            chunk = sorted_misses[i : i + BATCH_SIZE]
            preprocessed = _processor.preprocess_batch(chunk, src_lang=src_tag, tgt_lang=tgt_tag)
            inputs = tokenizer(
                preprocessed,
                truncation=True,
                padding="longest",
                return_tensors="pt",
                return_attention_mask=True,
            ).to(DEVICE)

            input_len = int(inputs["input_ids"].shape[1])
            dynamic_max_tokens = min(MAX_NEW_TOKENS, max(32, input_len * 2 + 16))

            with torch.inference_mode():
                generated = model.generate(
                    **inputs,
                    use_cache=True,
                    min_length=0,
                    max_new_tokens=dynamic_max_tokens,
                    num_beams=NUM_BEAMS,
                    num_return_sequences=1,
                )

            with tokenizer.as_target_tokenizer():
                decoded = tokenizer.batch_decode(
                    generated.detach().cpu().tolist(),
                    skip_special_tokens=True,
                    clean_up_tokenization_spaces=True,
                )
            postprocessed = _processor.postprocess_batch(decoded, lang=tgt_tag)
            for src_sent, text_out in zip(chunk, postprocessed):
                new_cache_entries.append((_sentence_key(src_tag, tgt_tag, src_sent), text_out))
                for pool_idx in miss_indices_by_sent[src_sent]:
                    translated_pool[pool_idx] = text_out

        _cache_put_many(new_cache_entries)

    results: List[str] = []
    for original, span in zip(texts, item_slices):
        if span is None:
            results.append(original)
        else:
            start, end = span
            results.append(" ".join(translated_pool[start:end]))
    return results, model_name


def _is_non_translatable(node: NavigableString) -> bool:
    if isinstance(node, Comment):
        return True
    for parent in node.parents:
        if getattr(parent, "name", None) in SKIP_TAGS:
            return True
        attrs = getattr(parent, "attrs", {}) or {}
        if attrs.get("translate") == "no":
            return True
        classes = attrs.get("class") or []
        if "notranslate" in classes:
            return True
    return False


def _translate_html_batch(
    html_items: List[str], src_tag: str, tgt_tag: str
) -> Tuple[List[str], str]:
    soups: List[Optional[BeautifulSoup]] = []
    nodes: List[NavigableString] = []
    node_texts: List[str] = []
    node_padding: List[Tuple[str, str]] = []

    for html in html_items:
        if _should_skip_text(html):
            soups.append(None)
            continue
        soup = BeautifulSoup(html, "html.parser")
        soups.append(soup)
        for text_node in soup.find_all(string=True):
            if _is_non_translatable(text_node):
                continue
            raw = str(text_node)
            stripped = raw.strip()
            if not stripped or bool(URL_OR_NUMERIC_RE.match(stripped)):
                continue
            leading = raw[: len(raw) - len(raw.lstrip())]
            trailing = raw[len(raw.rstrip()) :]
            nodes.append(text_node)
            node_texts.append(stripped)
            node_padding.append((leading, trailing))

    if not node_texts:
        direction = _select_direction(src_tag, tgt_tag)
        return html_items, DEFAULT_MODELS[direction]

    translated_texts, model_name = _translate_plain_batch(node_texts, src_tag, tgt_tag)
    for node, translated, (leading, trailing) in zip(nodes, translated_texts, node_padding):
        node.replace_with(f"{leading}{translated}{trailing}")

    out = [
        original if soup is None else str(soup)
        for original, soup in zip(html_items, soups)
    ]
    return out, model_name


@app.get("/health")
def health():
    return {
        "status": "ok",
        "device": DEVICE,
        "cpu_threads": CPU_THREADS if DEVICE == "cpu" else None,
        "cpu_int8": ENABLE_CPU_INT8 if DEVICE == "cpu" else False,
        "loaded_models": list(_loaded_models.keys()),
    }


@app.post("/translate", response_model=TranslateResponse)
def translate(req: TranslateRequest):
    src_tag = _resolve_lang(req.source)
    tgt_tag = _resolve_lang(req.target)

    if not req.texts or src_tag == tgt_tag:
        return TranslateResponse(translations=req.texts, model="none")

    if req.is_html:
        translations, model_name = _translate_html_batch(req.texts, src_tag, tgt_tag)
    else:
        translations, model_name = _translate_plain_batch(req.texts, src_tag, tgt_tag)

    return TranslateResponse(translations=translations, model=model_name)
