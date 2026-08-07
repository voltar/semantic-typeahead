# Semantic Type-Ahead

Hybrid **type-ahead / autocomplete** for **NL2SQL** and similar question-to-query flows:  
suggestions by **typo + prefix** *and* by **meaning** — without taking free phrasing away from the user.

```text
Input  →  Lex (fuzzy, stopwords)  ∪  Semantic (embeddings)
       →  Balanced or Semantic-First ranking
       →  Catalog hit  or  free-text question → NL2SQL
```

Aimed at catalogs up to roughly **a few thousand** entries, fully **in-process** (no search server).

---

## Use case: NL2SQL with assistance, not coercion

In an **NL2SQL application**, business users ask questions in natural language  
(“Show me all firewalls at site Thun”). Many of those questions **repeat**: same CI types, sites, vendors, report shapes. Retyping the full sentence every time is slow, error-prone, and annoying — especially on long, template-like catalogs.

**Semantic Type-Ahead** is built for that gap:

| Goal | What the user experiences |
|------|---------------------------|
| **Find frequent questions faster** | As they type, matching **catalog questions** appear (prefix, typos, similar meaning). One click sends a proven phrasing to NL2SQL. |
| **Less typing** | Often a short stub is enough (“Firew Thun”, “Backups Zurich”); the catalog fills in the rest. |
| **Free choice remains** | Users are **not** locked to the catalog. A new or varied question (e.g. “how many legs does a camel have”) can be submitted **exactly as typed** — similar hits (e.g. “…cow”) do **not** overwrite the input. |
| **Catalog grows with use** | Sensible free-text questions can optionally be added to the catalog and show up as suggestions next time. |

In short: **assist, don’t dictate.**  
Type-ahead is a **helper for recurring NL2SQL questions**, not a mandatory menu. Suggestions speed up the day-to-day workflow; the downstream NL2SQL pipeline always receives the string the user **explicitly confirmed** — catalog line **or** free input.

```text
┌──────────────────────────────────────────────────────────────┐
│  User types “Firewall site…”                                 │
│                                                              │
│  ① Free question to NL2SQL: Firewall site Thun      ← new    │
│  ② Show me all firewalls at site Thun.              ← catalog│
│  ③ List all firewalls at site St. Gallen.                    │
│                                                              │
│  Enter / select → that exact string → NL2SQL                 │
└──────────────────────────────────────────────────────────────┘
```

Typical placement: a search field in a **chat, portal, or Teams tab**, in front of the real NL2SQL backend. Type-ahead does **not** replace the LLM or SQL generation — it **shortens the path** from intent to a canonical (or deliberately new) question.

---

## Features

| Area | What you get |
|------|----------------|
| **Hybrid ranking** | rapidfuzz (token_set / WRatio / partial) + Sentence-Transformers (cosine) |
| **Two modes** | `balanced` (default/production) and `semantic_first` (closer to pure semantic autocomplete) |
| **Union pool / full scan** | Semantics are not trapped behind a lex-only candidate gate |
| **Disk cache** | Passage embeddings as `.npz` (fingerprint = model + catalog) |
| **Free-text path** | Typed string goes to NL2SQL unchanged; similar catalog rows never silently replace it |
| **Catalog upkeep** | Optional auto-save of new questions (JSON + embedding) |
| **Eval** | Offline hit@k, MRR, latency, mode comparison |
| **UI** | Streamlit + searchbox, sidebar tuning, A/B compare · optional [Teams Fluent mock](teams/) |

---

## Requirements

- Python **≥ 3.10**
- ~0.5–1 GB RAM on first model download (`multilingual-e5-small`)

```bash
# with uv
uv sync
# or pip
pip install -r requirements.txt
```

---

## Quick start

```bash
# Demo UI (Python / Streamlit)
streamlit run app.py

# Offline eval (both ranking modes)
python eval_typeahead.py --mode both

# M365 Teams tab mock (Fluent UI)
cd teams && npm install && npm run dev
```

- Default catalog: [`it_nl2sql_fragen.json`](it_nl2sql_fragen.json) (German NL2SQL sample questions)  
- Teams package: [`teams/`](teams/) — see [`teams/README.md`](teams/README.md)

On first Python app start the embedding model is downloaded and passage vectors are computed; afterwards they live under `.cache/embeddings/`.

---

## Project layout

```text
.
├── app.py                    # Streamlit demo, NL2SQL handoff, catalog save
├── semantic_typeahead.py     # Engine: embeddings, lex, ranking, cache
├── eval_typeahead.py         # Offline metrics
├── eval_cases.json           # Gold queries for eval
├── it_nl2sql_fragen.json     # Question catalog
├── teams/                    # M365 Teams + Fluent UI mock app
├── requirements.txt
├── pyproject.toml
└── .cache/                   # Embeddings + last eval (gitignored)
```

---

## Ranking concepts

### Balanced (default)

- Lexical score on **stopword-stripped** text (less “show me all …” boilerplate)
- Semantic cosine (E5, L2-normalized)
- Mix with a **length ramp**: short input → more lex; longer → more meaning
- Optional: contains/prefix boost, `τ_final`, `τ_sem` (raw cosine)

### Semantic First

- Primarily cosine (similar spirit to [semantic-autocomplete](https://github.com/Mihaiii/semantic-autocomplete))
- Prefix / contains as tie-break
- Very short queries (&lt; 3 chars): lex escape

### Free question vs catalog

1. Dropdown **first row**: `Free question to NL2SQL: …` → exactly the typed string  
2. Further rows: similar catalog entries (suggestions only)  
3. Button **“Send typed question to NL2SQL”** as fallback  
4. New questions: sidebar **auto-save free questions** (JSON + engine)

The real pipeline hook is `send_to_nl2sql()` in `app.py`.

---

## Engine from code

```python
from semantic_typeahead import SemanticTypeahead

engine = SemanticTypeahead(
    texts=["Show all firewalls", "List servers in production", ...],
    model_name="intfloat/multilingual-e5-small",  # see “Choosing model_name”
    cache_dir=".cache/embeddings",
    semantic_full_scan=True,       # fine at ~1k rows
    max_semantic_weight=0.7,
    ramp_chars=6,
    e5_prefixes=True,              # False for non-E5 models
)

hits = engine.suggest(
    "firew prod",
    k=8,
    mode="balanced",               # or "semantic_first"
    semantic_threshold=None,       # e.g. 0.55 on raw cosine
    final_threshold=None,          # e.g. 0.25 on final score
)

for s in hits:
    print(s.score, s.lexical, s.semantic, s.text)

engine.add("How many camels have four legs?")  # + optional disk cache
```

---

## Using other languages

The pipeline is language-agnostic. Language shows up in three places: **`model_name`**, **stopwords / tokenization**, **catalog + eval**.

You will almost always want to **tune `model_name` (and often tokenization)** for the target language family — the German default is a starting point, not a global optimum. See [Choosing `model_name`](#choosing-model_name) below, including **CJK (Chinese, Japanese, Korean)**.

### 1. Multilingual default (easiest path)

`intfloat/multilingual-e5-small` covers many languages reasonably well (DE, EN, FR, ES, IT, NL, and others including some CJK signal).

```python
SemanticTypeahead(
    texts=my_french_questions,
    model_name="intfloat/multilingual-e5-small",
    e5_prefixes=True,   # keep query: / passage: for E5
    cache_dir=".cache/embeddings",
)
```

Put the catalog in a JSON string list in the target language and point `app.py` at it:

```python
FRAGEN_PATH = Path("fr_nl2sql_questions.json")
```

### 2. Choosing `model_name`

Pick the smallest model that is **strong on your language + domain**, then measure with `eval_typeahead.py`. Changing `model_name` (or the catalog) creates a **new cache fingerprint** automatically.

| Goal | Example `model_name` | `e5_prefixes` | Notes |
|------|----------------------|---------------|--------|
| Multilingual default | `intfloat/multilingual-e5-small` | `True` | Good DE/EN/EU baseline; OK first try for many locales |
| Stronger multilingual | `intfloat/multilingual-e5-base` | `True` | Better quality, slower/heavier |
| English-only, tiny | `sentence-transformers/all-MiniLM-L6-v2` | `False` | Fast; weak outside English |
| English retrieval-oriented | `intfloat/e5-small-v2` / `e5-base-v2` | `True` | Often strong for EN paraphrase |
| **Chinese (zh)** | `shibing624/text2vec-base-chinese`, `BAAI/bge-small-zh-v1.5`, `BAAI/bge-base-zh-v1.5` | `False` (unless model docs say otherwise) | Prefer **zh-specialized** over generic MiniLM |
| **Japanese (ja)** | `cl-tohoku/bert-base-japanese-v3` (via ST wrapper), `intfloat/multilingual-e5-base`, community `*-ja` embedding models on HF | depends | Multilingual-e5 is a solid start; dedicated JA models often win on short queries |
| **Korean (ko)** | `jhgan/ko-sroberta-multitask`, `snunlp/KR-SBERT-V40K-klueNLI-augSTS`, or multilingual-e5-base | `False` / `True` per card | KO-specific SBERT-style models usually beat EN-only models |
| Cross-lingual catalog (e.g. EN UI, ZH catalog) | `intfloat/multilingual-e5-base` (or larger) | `True` | Same embedding space for mixed scripts |
| Your domain fine-tune | Any Sentence-Transformers-compatible HF repo | per training | Best long-term if you have labeled pairs |

```python
# Example: Chinese catalog
SemanticTypeahead(
    texts=zh_catalog,
    model_name="BAAI/bge-small-zh-v1.5",
    e5_prefixes=False,
    cache_dir=".cache/embeddings-zh",
)

# Example: stronger multilingual / CJK-friendly default
SemanticTypeahead(
    texts=mixed_catalog,
    model_name="intfloat/multilingual-e5-base",
    e5_prefixes=True,
)
```

Always check the model card for:

- required prefixes (`query:` / `passage:`, `Represent this sentence…`, none)
- max sequence length  
- whether embeddings should be normalized (this project assumes **L2-normalized** vectors for cosine ≈ dot product)

### 3. CJK notes (Chinese, Japanese, Korean)

Latin-centric defaults in this repo are **not enough** for production CJK:

| Concern | Why it matters | What to do |
|---------|----------------|------------|
| **`model_name`** | EN MiniLM-style models underperform on zh/ja/ko semantics | Prefer multilingual-e5 **or** language-specific embedding models (table above) |
| **Tokenization (`_TOKEN_RE`)** | Default regex is Latin (+ German umlauts). CJK characters may not split into useful “words” | Extend the regex and/or use a real segmenter (see below) |
| **Lexical fuzzy** | Character n-grams help; space-separated “words” often don’t exist (esp. Chinese) | Rely more on **semantic** for short CJK input; tune `ramp_chars` lower; keep substring/contains |
| **Stopwords** | DE list is useless for CJK | Replace with zh/ja/ko function-word lists (and domain boilerplate) |
| **Prefix typing** | Japanese/Korean IME and Chinese pinyin input behave differently from Latin prefix type-ahead | Expect weaker pure-prefix UX unless you index **reading/romaji/pinyin** forms |
| **Eval** | Western gold sets don’t transfer | Build 30–50 local queries (typo/IME noise, paraphrase, entity) |

**Tokenization sketch** (illustrative — adapt in `semantic_typeahead.py`):

```python
# Broader script coverage (still no true CJK word segmentation)
_TOKEN_RE = re.compile(
    r"[a-z0-9äöüßа-яё]+|"
    r"[\u4e00-\u9fff]+|"          # CJK Unified Ideographs (zh/ja kanji overlap)
    r"[\u3040-\u309f]+|"          # Hiragana
    r"[\u30a0-\u30ff]+|"          # Katakana
    r"[\uac00-\ud7af]+",          # Hangul syllables
    re.IGNORECASE,
)
```

For **Chinese**, character or bigram features + a strong zh embedding model often beat naive “space tokens”.  
For **Japanese**, consider morphological tokenization (e.g. fugashi/mecab) before lex scoring.  
For **Korean**, Hangul syllable runs work better than Latin assumptions; KO SBERT models help a lot.

**Practical recommendation for CJK NL2SQL demos**

1. Start with `intfloat/multilingual-e5-base` + full semantic scan.  
2. If quality is weak, switch to a **language-specific** embedding model from the table.  
3. Fix `_TOKEN_RE` / stopwords; re-run `eval_typeahead.py`.  
4. Optionally raise semantic weight earlier (`ramp_chars=3–4`) because lex is less reliable without segmentation.

### 4. Stopwords (important for lexical quality)

Stopwords affect **lex/contains only**, not embeddings.

In [`semantic_typeahead.py`](semantic_typeahead.py), `_STOPWORDS` is tuned for **German + NL2SQL boilerplate**. For another language:

1. Add common function words (articles, prepositions, auxiliaries).  
2. Add **your** template boilerplate (`show`, `list`, `give`, … / local equivalents).  
3. **Do not** stop entity types, sites, product names, or intent-bearing aggregates.  
4. Optionally start from `stopwords-iso` / spaCy lists, then harden to the domain.

English sketch:

```python
_STOPWORDS = frozenset({
    "a", "an", "the", "of", "in", "on", "at", "to", "for", "from", "with",
    "and", "or", "is", "are", "was", "were", "be", "been",
    "show", "list", "give", "me", "all", "get", "display", "what", "which",
    "please", "total", "overall",
})
# Prefer keeping: many, count, sum, average (intent)
```

### 5. Catalog & eval per language

| Artifact | Change |
|----------|--------|
| `*.json` catalog | Questions in the target language |
| `eval_cases.json` | Queries + `gold_contains` / `gold_any` in that language |
| `app.py` UI strings | Translate labels if needed |

```bash
python eval_typeahead.py \
  --catalog zh_questions.json \
  --cases eval_cases_zh.json \
  --model BAAI/bge-small-zh-v1.5 \
  --mode both
```

### 6. Checklist: new language

- [ ] Catalog JSON (one question per string)  
- [ ] **`model_name` optimized for the language** (+ correct `e5_prefixes`)  
- [ ] `_STOPWORDS` and `_TOKEN_RE` (critical for CJK)  
- [ ] `FRAGEN_PATH` / cache dir  
- [ ] 20–50 eval cases (prefix/IME, typo, paraphrase, entity)  
- [ ] Clear Streamlit cache (`C`) after engine code changes  

### 7. Mixed / multilingual catalogs

A **multilingual** embedding model + **union** stopword sets can work when users mix languages. Cleaner options: separate catalogs, or a language detector before `suggest` (not built in).

---

## Eval

```bash
python eval_typeahead.py --mode both
python eval_typeahead.py --mode balanced --no-full-scan    # union pool
python eval_typeahead.py --tau-sem 0.55 --tau-final 0.25
```

Metrics: **hit@k**, **MRR**, latency p50/p95; details in `.cache/eval_last.json`.

Gold format in `eval_cases.json`:

```json
{
  "id": "entity-firewall",
  "query": "Firewalls St. Gallen",
  "kind": "entity",
  "gold_contains": ["Firewall", "St. Gallen"]
}
```

or exact catalog lines via `"gold_any": ["…"]`.

---

## Configuration overview

| Parameter | Default | Meaning |
|-----------|---------|---------|
| `model_name` | `intfloat/multilingual-e5-small` | Embedding model — **tune per language** |
| `e5_prefixes` | `True` | `query:` / `passage:` for E5-family models |
| `max_semantic_weight` | `0.7` | Balanced: max semantic share |
| `ramp_chars` | `6` | When alpha reaches max (consider lower for CJK) |
| `candidate_pool` | `64` | Top-N per channel in union pool |
| `semantic_full_scan` | `True` | All rows vs union pool |
| `cache_dir` | e.g. `.cache/embeddings` | Passage cache |
| `mode` | `balanced` | or `semantic_first` |
| `semantic_threshold` | `None` | Cut on **raw cosine** (+ lex escape) |
| `final_threshold` | `None` | Cut on final score 0…1 |
| `contains_boost` | `0.12` | Bonus for substring/token hit |

---

## Tips & limits

- **Catalog quality beats model size** for template-like questions.  
- After changing `semantic_typeahead.py`, **clear Streamlit cache** (`C`).  
- Beyond ~10k–50k rows, consider ANN (FAISS/HNSW); until then full scan is usually fine.  
- Over-aggressive stopwords make short queries thin; semantics + full scan often compensate.  
- For CJK, treat **`model_name` + tokenization** as first-class config, not afterthoughts.  
- Entity boost (CI type + site + vendor) is the next quality jump beyond stopwords — not built in yet.

---

## Acknowledgments

Special thanks to **[Mihai Chirculescu](https://github.com/Mihaiii)** for open-sourcing
**[semantic-autocomplete](https://github.com/Mihaiii/semantic-autocomplete)** —
a clear, practical demonstration of client-side semantic ranking (embeddings + cosine similarity,
with substring boosts) that informed parts of this project’s design discussion and the
`semantic_first` mode. Grateful for that work and for making it easy to learn from.

---

## License / origin

Experimental demo setup for semantic type-ahead in an NL2SQL context.  
Ranking ideas draw on hybrid retrieval and client-side semantic autocomplete patterns (cosine + contains),
including inspiration from the project above.
