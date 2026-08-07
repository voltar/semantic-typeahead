"""
semantic_typeahead.py

Hybrider (lexikalisch + semantisch) Type-Ahead fuer eine kleine Textliste
(< ~5'000 Eintraege). Laeuft komplett in-process, kein externer Dienst.

Modi
----
- balanced (Default, produktiv):
    Lex (token_set + WRatio, Stopwords) + Semantic mit Laengen-Ramp,
    Union-Pool (lex ∪ sem) oder Full-Scan, leichte Contains-Boosts.
- semantic_first (npm-nah / semantic-autocomplete):
    Primaer Roh-Cosinus; Prefix/Contains als harter Tie-Break;
    Lex nur als Escape bei sehr kurzen Queries (<3 Zeichen).

Thresholds
----------
- semantic_threshold: auf ROH-Cosinus (nicht min-max). Escape: prefix|contains|starker Lex.
- final_threshold: auf dem geclippten Final-Score 0..1.

Abhaengigkeiten:
    pip install sentence-transformers rapidfuzz numpy
"""

from __future__ import annotations

import hashlib
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional, Sequence, Union

import numpy as np
from rapidfuzz import fuzz, process

PathLike = Union[str, Path]

# ---------------------------------------------------------------------------
# Stopwords nur fuer LEX / Contains-Tokens — Embeddings sehen den Rohtext.
#
# Schicht A: strukturell (Artikel, Praepositionen, Hilfsverben)
# Schicht B: NL2SQL-Boilerplate (zeige/gib/liste/…)
# Schicht C: Meta/Sortier-Floskeln aus dem Katalog
#
# Bewusst KEIN Stop: viele, server, standort, hersteller, abteilung,
# aggregate (summe/minimum/…), entities, Zahlen.
# ---------------------------------------------------------------------------
_STOPWORDS = frozenset(
    {
        # --- A: strukturell ---
        "a",
        "am",
        "an",
        "auf",
        "aus",
        "bei",
        "das",
        "dem",
        "den",
        "der",
        "des",
        "die",
        "ein",
        "eine",
        "einem",
        "einer",
        "eines",
        "es",
        "hat",
        "haben",
        "im",
        "in",
        "ist",
        "sind",
        "je",
        "mit",
        "nach",
        "oder",
        "und",
        "von",
        "zu",
        "zum",
        "zur",
        # --- B: Query- / Template-Boilerplate ---
        "alle",
        "aller",
        "alles",
        "anzahl",  # oft Floskel; Count-Intent bleibt ueber "viele"/Zahlen/Semantic
        "gib",
        "gibt",
        "liste",
        "mir",
        "pro",
        "top",
        "übersicht",
        "ubersicht",
        "uebersicht",
        "was",
        "welche",
        "welcher",
        "welches",
        "wie",
        "zeig",
        "zeige",
        # --- C: Meta / Sortier-Syntax (Katalog) ---
        "absteigend",
        "aufsteigend",
        "bitte",
        "doch",
        "erfasst",
        "ersten",
        "insgesamt",
        "mal",
        "sortiere",
        "sortiert",
    }
)

# Buchstaben/Ziffern; optionale interne Punkte (24.04 / st.gallen)
_TOKEN_RE = re.compile(r"[a-z0-9äöüß]+(?:\.[a-z0-9äöüß]+)*", re.IGNORECASE)


@dataclass
class Suggestion:
    text: str
    index: int
    score: float  # finaler Score 0..1
    lexical: float  # roher lexikalischer Teilscore 0..1
    semantic: float  # roher semantischer Teilscore (Cosinus)


def _dedupe_texts(texts: Sequence[str]) -> list[str]:
    seen: set[str] = set()
    clean: list[str] = []
    for t in texts:
        t = (t or "").strip()
        if not t or t in seen:
            continue
        seen.add(t)
        clean.append(t)
    return clean


def catalog_fingerprint(
    texts: Sequence[str],
    model_name: str,
    e5_prefixes: bool,
) -> str:
    """Stabiler Hash ueber Modell + Kataloginhalt (Reihenfolge zaehlt)."""
    h = hashlib.sha256()
    h.update(model_name.encode("utf-8"))
    h.update(b"\0")
    h.update(b"1" if e5_prefixes else b"0")
    h.update(b"\0")
    for t in texts:
        h.update(t.encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()[:20]


def _slug(model_name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9._-]+", "_", model_name)[:80]


def _tokens(text: str) -> list[str]:
    """
    Tokenisiert fuer Lex/Contains.
    - casefold
    - keine klebenden Satzendpunkte (produktion. → produktion)
    - Abkuerzungen mit Punkt: st.gallen → st, gallen
    - Versionen: 24.04 bleibt 24.04
    """
    out: list[str] = []
    for m in _TOKEN_RE.finditer(text or ""):
        raw = m.group(0).casefold()
        if "." in raw:
            parts = [p for p in raw.split(".") if p]
            if parts and all(p.isdigit() for p in parts):
                out.append(".".join(parts))  # 24.04
            else:
                out.extend(parts)  # st.gallen → st, gallen
        else:
            out.append(raw)
    return out


def _content_tokens(text: str) -> list[str]:
    return [t for t in _tokens(text) if t not in _STOPWORDS and len(t) > 1]


def _content_string(text: str) -> str:
    """Stopwort-reduzierter String fuer Fuzzy (Reihenfolge bleibt)."""
    toks = _content_tokens(text)
    return " ".join(toks) if toks else (text or "").strip().casefold()


class SemanticTypeahead:
    """
    Parameters
    ----------
    texts : Sequence[str]
        Katalog gegen den vervollstaendigt wird.
    model_name : str
        SentenceTransformer-Modell (Default multilingual e5-small).
    e5_prefixes : bool
        e5: "query: " / "passage: " Praefixe.
    max_semantic_weight : float
        Balanced: Obergrenze alpha fuer Semantic.
    ramp_chars : int
        Balanced: ab so vielen Zeichen ist alpha maximal.
    embed_fn : optional
        Eigener Embedder (L2-normierte Vektoren).
    candidate_pool : int
        Groesse je Kanal im Union-Pool (lex ∪ sem), wenn nicht full-scan.
    cache_dir : optional path
        Passage-Embeddings cachen (.npz).
    semantic_full_scan : bool
        Default True bei n klein: Semantic/Ranking ueber alle Eintraege.
        False → Union-Pool (nie nur Lex-Gate).
    """

    def __init__(
        self,
        texts: Sequence[str],
        model_name: str = "intfloat/multilingual-e5-small",
        e5_prefixes: bool = True,
        max_semantic_weight: float = 0.7,
        ramp_chars: int = 6,
        embed_fn: Optional[Callable[[Sequence[str], bool], np.ndarray]] = None,
        candidate_pool: int = 64,
        cache_dir: Optional[PathLike] = None,
        semantic_full_scan: bool = True,
    ) -> None:
        self.texts = _dedupe_texts(texts)
        self.model_name = model_name
        self.e5_prefixes = e5_prefixes
        self.max_semantic_weight = float(max_semantic_weight)
        self.ramp_chars = max(1, int(ramp_chars))
        self.candidate_pool = max(8, int(candidate_pool))
        self.semantic_full_scan = bool(semantic_full_scan)
        self._lock = threading.RLock()
        self._cache_dir = Path(cache_dir) if cache_dir is not None else None
        self._cache_path: Optional[Path] = None
        self.cache_hit = False

        # Voraus: lower + content-strings fuer schnelles Lex/Contains
        self._texts_lower = [t.casefold() for t in self.texts]
        self._content_texts = [_content_string(t) for t in self.texts]
        self._content_token_sets = [set(_content_tokens(t)) for t in self.texts]

        if embed_fn is not None:
            self._embed = embed_fn
        else:
            from sentence_transformers import SentenceTransformer  # lazy import

            model = SentenceTransformer(model_name)

            def _default_embed(items: Sequence[str], is_query: bool) -> np.ndarray:
                items = list(items)
                if self.e5_prefixes:
                    prefix = "query: " if is_query else "passage: "
                    items = [prefix + x for x in items]
                vecs = model.encode(
                    items,
                    normalize_embeddings=True,
                    convert_to_numpy=True,
                    batch_size=64,
                    show_progress_bar=False,
                )
                return np.asarray(vecs, dtype=np.float32)

            self._embed = _default_embed

        self._emb = self._load_or_build_embeddings()
        if self._emb.ndim != 2 or len(self._emb) != len(self.texts):
            raise ValueError("embed_fn muss eine (n, d)-Matrix passend zu texts liefern.")

    # -- cache ------------------------------------------------------------

    def _cache_file(self) -> Optional[Path]:
        if self._cache_dir is None:
            return None
        fp = catalog_fingerprint(self.texts, self.model_name, self.e5_prefixes)
        return self._cache_dir / f"passages_{_slug(self.model_name)}_{fp}.npz"

    def _load_or_build_embeddings(self) -> np.ndarray:
        if not self.texts:
            return np.zeros((0, 1), dtype=np.float32)

        path = self._cache_file()
        self._cache_path = path

        if path is not None and path.is_file():
            try:
                data = np.load(path, allow_pickle=False)
                emb = np.asarray(data["embeddings"], dtype=np.float32)
                cached_texts = [str(x) for x in data["texts"].tolist()]
                if (
                    emb.ndim == 2
                    and len(emb) == len(self.texts)
                    and cached_texts == self.texts
                ):
                    self.cache_hit = True
                    return emb
            except Exception:
                pass

        emb = self._embed(self.texts, False)
        self.cache_hit = False
        self._persist_cache(emb)
        return emb

    def _persist_cache(self, emb: Optional[np.ndarray] = None) -> None:
        if self._cache_dir is None:
            return
        self._cache_dir.mkdir(parents=True, exist_ok=True)
        path = self._cache_file()
        if path is None:
            return
        matrix = self._emb if emb is None else emb
        if matrix.size == 0 or len(self.texts) == 0:
            return
        tmp = path.with_name(path.name + ".writing.npz")
        texts_arr = np.asarray(self.texts, dtype=np.str_)
        np.savez_compressed(
            tmp,
            embeddings=np.asarray(matrix, dtype=np.float32),
            texts=texts_arr,
            model_name=np.asarray(self.model_name),
            e5_prefixes=np.asarray(bool(self.e5_prefixes)),
        )
        tmp.replace(path)
        self._cache_path = path

    # -- intern -----------------------------------------------------------

    @staticmethod
    def _minmax(a: np.ndarray) -> np.ndarray:
        a = np.asarray(a, dtype=np.float32)
        if a.size == 0:
            return a
        lo, hi = float(a.min()), float(a.max())
        if hi - lo < 1e-9:
            return np.full_like(a, 0.5)
        return (a - lo) / (hi - lo)

    def _snapshot(self) -> tuple[list[str], list[str], list[str], list[set[str]], np.ndarray]:
        with self._lock:
            return (
                list(self.texts),
                list(self._texts_lower),
                list(self._content_texts),
                list(self._content_token_sets),
                self._emb,
            )

    def _lexical_scores(self, query: str, content_texts: Sequence[str]) -> np.ndarray:
        """Mix aus token_set (Inhalt) + WRatio (Inhalt) — weniger Boilerplate."""
        q_content = _content_string(query)
        if not q_content:
            q_content = query.casefold()

        # processor=None: wir liefern schon normalisierte content-strings
        ts = (
            np.asarray(
                process.cdist(
                    [q_content],
                    list(content_texts),
                    scorer=fuzz.token_set_ratio,
                    processor=None,
                    workers=-1,
                )[0],
                dtype=np.float32,
            )
            / 100.0
        )
        wr = (
            np.asarray(
                process.cdist(
                    [q_content],
                    list(content_texts),
                    scorer=fuzz.WRatio,
                    processor=None,
                    workers=-1,
                )[0],
                dtype=np.float32,
            )
            / 100.0
        )
        # leichte partial fuer Prefix-artige Content-Tokens
        pr = (
            np.asarray(
                process.cdist(
                    [q_content],
                    list(content_texts),
                    scorer=fuzz.partial_ratio,
                    processor=None,
                    workers=-1,
                )[0],
                dtype=np.float32,
            )
            / 100.0
        )
        return np.clip(0.50 * ts + 0.30 * wr + 0.20 * pr, 0.0, 1.0)

    @staticmethod
    def _top_indices(scores: np.ndarray, pool: int) -> np.ndarray:
        n = int(scores.shape[0])
        pool = min(pool, n)
        if pool >= n:
            return np.arange(n, dtype=np.int64)
        return np.argpartition(-scores, pool - 1)[:pool].astype(np.int64)

    def _union_pool(
        self,
        lex_all: np.ndarray,
        sem_all: np.ndarray,
        pool: int,
        full_scan: bool,
    ) -> np.ndarray:
        n = int(lex_all.shape[0])
        if full_scan or pool >= n:
            return np.arange(n, dtype=np.int64)
        lex_idx = self._top_indices(lex_all, pool)
        sem_idx = self._top_indices(sem_all, pool)
        return np.unique(np.concatenate([lex_idx, sem_idx]))

    # -- API --------------------------------------------------------------

    def add(self, text: str, *, persist: bool = True) -> bool:
        text = (text or "").strip()
        if not text:
            return False

        with self._lock:
            if text in self.texts:
                return False
            new_emb = self._embed([text], False)
            if new_emb.ndim == 1:
                new_emb = new_emb.reshape(1, -1)
            new_emb = new_emb.astype(np.float32, copy=False)
            self.texts.append(text)
            self._texts_lower.append(text.casefold())
            self._content_texts.append(_content_string(text))
            self._content_token_sets.append(set(_content_tokens(text)))
            if self._emb.size == 0:
                self._emb = new_emb
            else:
                self._emb = np.vstack([self._emb, new_emb])
            if persist:
                self._persist_cache()
            return True

    def suggest(
        self,
        query: str,
        k: int = 8,
        mode: str = "balanced",
        semantic_threshold: Optional[float] = None,
        final_threshold: Optional[float] = None,
        contains_boost: float = 0.12,
        semantic_full_scan: Optional[bool] = None,
    ) -> list[Suggestion]:
        """
        Parameters
        ----------
        mode :
            "balanced" | "semantic_first"
        semantic_threshold :
            Cut auf ROH-Cosinus. Escape: prefix, contains, oder lex >= 0.85.
        final_threshold :
            Cut auf finalem Score (0..1) nach Clip.
        contains_boost :
            Balanced: additiver Bonus bei Substring/Token-Hit (danach clip).
            Semantic-First: steuert nur die Staerke des Tie-Break-Offsets (0..1 skaliert).
        semantic_full_scan :
            None → self.semantic_full_scan. True = alle n, False = Union-Pool.
        """
        query = (query or "").strip()
        if not query:
            return []

        texts, texts_lower, content_texts, content_token_sets, emb = self._snapshot()
        n = len(texts)
        if n == 0:
            return []

        k = max(1, min(int(k), n))
        mode = (mode or "balanced").strip().lower().replace("-", "_")
        if mode not in {"balanced", "semantic_first"}:
            mode = "balanced"

        full_scan = self.semantic_full_scan if semantic_full_scan is None else bool(semantic_full_scan)
        # semantic_first immer full (npm-Verhalten)
        if mode == "semantic_first":
            full_scan = True

        tau_sem = (
            None
            if semantic_threshold is None
            else float(np.clip(semantic_threshold, 0.0, 1.0))
        )
        tau_final = (
            None if final_threshold is None else float(np.clip(final_threshold, 0.0, 1.0))
        )
        contains_boost = float(np.clip(contains_boost, 0.0, 1.0))

        q_lower = query.casefold()
        q_content_toks = set(_content_tokens(query))

        # --- signals (full catalog) ---
        lex_all = self._lexical_scores(query, content_texts)

        prefix = np.fromiter(
            (1.0 if tl.startswith(q_lower) else 0.0 for tl in texts_lower),
            dtype=np.float32,
            count=n,
        )
        # Substring ODER Content-Token-Overlap (Stopwords ignoriert)
        contains = np.zeros(n, dtype=np.float32)
        q_long = [t for t in q_content_toks if len(t) >= 3]
        for i, (tl, tset) in enumerate(zip(texts_lower, content_token_sets)):
            if q_lower in tl:
                contains[i] = 1.0
                continue
            if q_content_toks and q_content_toks.issubset(tset):
                contains[i] = 1.0
                continue
            if q_long:
                hits = sum(1 for t in q_long if t in tset)
                ratio = hits / len(q_long)
                if ratio >= 1.0:
                    contains[i] = 1.0
                elif ratio >= 0.67:
                    contains[i] = 0.5

        # Prefix-Boost auf Lex
        lex_all = np.clip(lex_all + 0.15 * prefix, 0.0, 1.0)

        if len(query) >= 2 and emb.shape[0] == n:
            qv = self._embed([query], True)[0]
            sem_all = emb @ qv  # Roh-Cosinus
        else:
            sem_all = np.zeros(n, dtype=np.float32)

        # --- candidate pool ---
        cand_idx = self._union_pool(lex_all, sem_all, self.candidate_pool, full_scan)

        lex = lex_all[cand_idx]
        sem = sem_all[cand_idx]  # ROH
        prefix_c = prefix[cand_idx]
        contains_c = contains[cand_idx]
        lex_norm = self._minmax(lex)
        sem_norm = self._minmax(sem)

        # --- mode scoring ---
        # Headroom fuer Boosts, damit nicht alles auf 1.0 klebt und die
        # relative Ordnung (sem/lex) erhalten bleibt.
        boost_c = np.minimum(contains_c, 1.0)
        if mode == "semantic_first":
            if len(query) < 3:
                # Escape: kurzes Tippen = balanced-aehnlich
                base = 0.70 * lex_norm + 0.30 * sem_norm
                final = 0.90 * base + 0.10 * np.maximum(prefix_c, boost_c)
            else:
                # npm-nah: Cosinus primaer; contains/prefix als harter Vorrang
                base = 0.92 * sem_norm + 0.08 * lex_norm
                boost = np.maximum(prefix_c, boost_c)
                # bis +0.25 Headroom, skaliert mit contains_boost
                final = 0.75 * base + (0.10 + 0.15 * contains_boost) * boost
        else:
            alpha = self.max_semantic_weight * min(len(query) / self.ramp_chars, 1.0)
            base = (1.0 - alpha) * lex_norm + alpha * sem_norm
            final = (
                0.82 * base
                + contains_boost * boost_c
                + 0.06 * prefix_c
            )

        final = np.clip(final, 0.0, 1.0)

        # --- thresholds ---
        keep = np.ones(final.shape[0], dtype=bool)
        if tau_sem is not None and len(query) >= 3:
            # ROH-Cosinus; Escape: prefix, contains, starkes Lex
            escape = (prefix_c > 0.0) | (contains_c >= 1.0) | (lex >= 0.85)
            keep &= (sem >= tau_sem) | escape

        if tau_final is not None:
            keep &= final >= tau_final

        if not np.all(keep):
            cand_idx = cand_idx[keep]
            lex = lex[keep]
            sem = sem[keep]
            final = final[keep]
            prefix_c = prefix_c[keep]
            contains_c = contains_c[keep]

        if final.size == 0:
            return []

        # Semantic-First: stabile Sortierung wie npm
        # (contains/prefix zuerst, dann score) — bereits im score, argsort reicht
        if mode == "semantic_first" and len(query) >= 3:
            # expliziter Tie-Break: (-boost, -final) mit boost = max(prefix, contains)
            boost = np.maximum(prefix_c, np.minimum(contains_c, 1.0))
            order = np.lexsort((-final, -boost))[:k]
        else:
            order = np.argsort(-final)[:k]

        out: list[Suggestion] = []
        for rank_i in order:
            i = int(cand_idx[rank_i])
            out.append(
                Suggestion(
                    text=texts[i],
                    index=i,
                    score=float(final[rank_i]),
                    lexical=float(lex[rank_i]),
                    semantic=float(sem[rank_i]),
                )
            )
        return out


if __name__ == "__main__":
    demo = SemanticTypeahead(
        [
            "Rechnung stornieren",
            "Rechnungsadresse aendern",
            "Passwort zuruecksetzen",
            "Lieferstatus pruefen",
            "Konto loeschen",
            "Gib mir alle Lizenzen.",
            "Gib mir alle Switches von Hersteller Cisco.",
        ],
        e5_prefixes=True,
        cache_dir=".cache/embeddings",
    )
    print("cache_hit", demo.cache_hit, "path", demo._cache_path)
    for mode in ("balanced", "semantic_first"):
        print(f"--- {mode} ---")
        for s in demo.suggest("zeig alle lizenzen", k=3, mode=mode):
            print(f"{s.score:5.2f}  lex={s.lexical:.2f} sem={s.semantic:.2f}  {s.text}")
