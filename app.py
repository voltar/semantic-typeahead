"""
app.py – Streamlit-Demo fuer den semantischen Type-Ahead.

    streamlit run app.py

Wichtig fuer neue / freie Fragen
--------------------------------
- Die getippte Frage wird NIEMALS stillschweigend durch einen aehnlichen
  Katalogtreffer ersetzt (z. B. Kamel ≠ Kuh).
- Im Dropdown steht die freie Eingabe immer als erste Option
  ("Freie Frage an NL2SQL: …"). Enter waehlt typischerweise diese.
- Nach Commit geht genau dieser String an NL2SQL (hier: Anzeige/Hook).
- Neue Fragen werden optional automatisch in den Katalog aufgenommen.
"""

from __future__ import annotations

import json
from pathlib import Path

import streamlit as st
from streamlit_searchbox import st_searchbox

from semantic_typeahead import SemanticTypeahead

st.set_page_config(page_title="Semantischer Type-Ahead", page_icon="🔎")

FRAGEN_PATH = Path("it_nl2sql_fragen.json")
CACHE_DIR = Path(".cache/embeddings")
MODEL_NAME = "intfloat/multilingual-e5-small"
_MIN_SAVE_LEN = 12

# Marker-Prefix nur fuer die Dropdown-Anzeige; Value bleibt der Roh-String.
_FREE_LABEL_PREFIX = "🚀 Freie Frage an NL2SQL: "


def _is_savable_question(text: str) -> bool:
    t = (text or "").strip()
    if len(t) < _MIN_SAVE_LEN:
        return False
    if t.endswith((" ", ",", ";")):
        return False
    if len(t.split()) < 3:
        return False
    return True


def _norm(s: str) -> str:
    return (s or "").strip().casefold()


def _find_exact_in_catalog(query: str) -> str | None:
    """Exakter Katalogtreffer (case-insensitive), sonst None."""
    nq = _norm(query)
    if not nq:
        return None
    for t in engine.texts:
        if _norm(t) == nq:
            return t
    return None


def _catalog_has(text: str) -> bool:
    return _find_exact_in_catalog(text) is not None


def _save_to_catalog(text: str) -> str:
    """
    Speichert text in JSON + Engine.
    Returns: 'added' | 'exists' | 'rejected'
    """
    text = (text or "").strip()
    if not text:
        return "rejected"
    if _catalog_has(text):
        return "exists"
    if not _is_savable_question(text):
        return "rejected"

    texte = json.loads(FRAGEN_PATH.read_text(encoding="utf-8"))
    # case-insensitive Duplikat in Datei
    if any(_norm(t) == _norm(text) for t in texte if isinstance(t, str)):
        engine.add(text)  # memory sync falls Drift
        return "exists"

    texte.append(text)
    FRAGEN_PATH.write_text(
        json.dumps(texte, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    engine.add(text)
    return "added"


def send_to_nl2sql(question: str, *, source: str) -> None:
    """
    Einziger Ausgangspunkt fuer NL2SQL.
    Hier spaeter den echten Client aufrufen — question ist final & unveraendert.
    """
    question = (question or "").strip()
    if not question:
        return

    st.session_state["nl2sql_query"] = question
    st.session_state["nl2sql_source"] = source  # "free" | "catalog"
    st.session_state["nl2sql_ts"] = __import__("datetime").datetime.now().isoformat(
        timespec="seconds"
    )

    # Optional: neue freie Fragen in den Katalog
    if source == "free" and st.session_state.get("auto_save_new", True):
        st.session_state["nl2sql_save_status"] = _save_to_catalog(question)
    else:
        st.session_state["nl2sql_save_status"] = (
            "exists" if _catalog_has(question) else "skipped"
        )

    # --- hier echte NL2SQL-Pipeline anbinden ---
    # nl2sql_client.run(question)
    # ------------------------------------------


@st.cache_resource(show_spinner="Modell + Embeddings laden …")
def load_engine() -> SemanticTypeahead:
    raw = json.loads(FRAGEN_PATH.read_text(encoding="utf-8"))
    texts = [t for t in raw if isinstance(t, str) and t.strip()]
    return SemanticTypeahead(
        texts,
        model_name=MODEL_NAME,
        cache_dir=CACHE_DIR,
        semantic_full_scan=True,
    )


engine = load_engine()

# Defaults in session
if "auto_save_new" not in st.session_state:
    st.session_state["auto_save_new"] = True

# ── Sidebar ─────────────────────────────────────────────────────────────
st.sidebar.header("Ranking")
mode_label = st.sidebar.radio(
    "Modus",
    ["Balanced", "Semantic First"],
    index=0,
    help=(
        "Balanced: Hybrid mit Ramp (produktiv). "
        "Semantic First: Cosinus primaer + Contains/Prefix-Tie-Break (npm-nah)."
    ),
)
mode_key = "semantic_first" if mode_label == "Semantic First" else "balanced"

top_k = st.sidebar.slider("Top-K", 3, 12, 8, 1)

st.sidebar.subheader("Basic")
contains_boost = st.sidebar.slider(
    "Contains-Boost",
    0.0,
    0.4,
    0.12,
    0.01,
    help="Balanced: Bonus bei Substring/Token-Hit. Semantic First: staerkt Tie-Break.",
)

st.sidebar.subheader("Neue Fragen")
st.session_state["auto_save_new"] = st.sidebar.checkbox(
    "Freie Fragen auto in Katalog",
    value=st.session_state["auto_save_new"],
    help=(
        "Wenn du eine getippte Frage absendest, die noch nicht im Katalog ist, "
        "wird sie gespeichert (JSON + Embeddings). Aehnliche Treffer (Kuh) "
        "ersetzen die Eingabe (Kamel) nie."
    ),
)

st.sidebar.subheader("Thresholds")
st.sidebar.caption(
    "τ_sem greift auf **Roh-Cosinus** (nicht min-max). "
    "Escape: Prefix, Contains oder Lex ≥ 0.85. "
    "τ_final filtert den geclippten Final-Score."
)
final_threshold_active = st.sidebar.checkbox("Final-Threshold aktiv", value=False)
final_threshold = st.sidebar.slider(
    "τ_final",
    0.0,
    1.0,
    0.25,
    0.01,
    disabled=not final_threshold_active,
)
semantic_threshold_active = st.sidebar.checkbox("Semantic-Threshold aktiv", value=False)
semantic_threshold = st.sidebar.slider(
    "τ_sem (Roh-Cosinus)",
    0.0,
    1.0,
    0.55,
    0.01,
    disabled=not semantic_threshold_active,
)

with st.sidebar.expander("Advanced"):
    semantic_full_scan = st.checkbox(
        "Full-Scan / kein Pool-Cutoff",
        value=True,
        help="Aus: Union-Pool (Top-Lex ∪ Top-Sem). Semantic-First erzwingt Full-Scan.",
    )

if engine.cache_hit:
    st.sidebar.success("Embeddings: Disk-Cache")
else:
    st.sidebar.info("Embeddings: neu berechnet und gecacht")
st.sidebar.caption(f"Katalog: {len(engine.texts)} | dim={engine._emb.shape}")


def _suggest(query: str, *, k: int, mode: str) -> list:
    return engine.suggest(
        query,
        k=k,
        mode=mode,
        semantic_threshold=semantic_threshold if semantic_threshold_active else None,
        final_threshold=final_threshold if final_threshold_active else None,
        contains_boost=contains_boost,
        semantic_full_scan=semantic_full_scan,
    )


def search(query: str) -> list:
    """
    Dropdown-Optionen als (label, value)-Tuples.

    value ist IMMER der String, der bei Auswahl an NL2SQL geht.
    Freie Eingabe steht zuerst — wird nicht durch aehnliche Katalogzeilen ersetzt.
    """
    q = (query or "").strip()
    if not q:
        return []

    suggestions = [s.text for s in _suggest(q, k=top_k, mode=mode_key)]
    options: list = []

    exact = _find_exact_in_catalog(q)
    if exact is not None:
        # exakt bekannt → Katalog-Kanonik als erste Option
        options.append((f"✓ Katalog: {exact}", exact))
    else:
        # NEUE / freie Frage — value = getippter Text, unveraendert
        options.append((f"{_FREE_LABEL_PREFIX}{q}", q))

    seen = {_norm(exact) if exact else _norm(q)}
    for t in suggestions:
        nt = _norm(t)
        if nt in seen:
            continue
        seen.add(nt)
        options.append((t, t))

    return options


def _on_searchbox_submit(value) -> None:
    """Wird von st_searchbox nur bei echter Auswahl/Submit gerufen."""
    if value is None:
        return
    text = str(value).strip()
    if not text:
        return
    source = "catalog" if _catalog_has(text) else "free"
    send_to_nl2sql(text, source=source)


sb_key = f"typeahead_{mode_key}"

st.title("🔎 Semantischer Type-Ahead")
st.caption(
    f"Modus **{mode_label}** · Freie Eingabe hat Vorrang vor aehnlichen Vorschlaegen · "
    "Erste Dropdown-Zeile = genau dein Text an NL2SQL."
)

choice = st_searchbox(
    search,
    placeholder="Stelle mir eine Frage (Enter = freie Frage, wenn neu)",
    key=sb_key,
    rerun_on_update=True,
    # False: waehrend des Tippens kein stilles „Commit“ jedes Fragments
    default_use_searchterm=False,
    # Nach Auswahl den gewaehlten Wert (frei ODER Katalog) im Feld zeigen
    edit_after_submit="option",
    clear_on_submit=False,
    submit_function=_on_searchbox_submit,
    help=(
        "Vorschlaege sind optional. Die erste Zeile sendet deine getippte Frage "
        "unverändert an NL2SQL — auch wenn z. B. „Kuh“ aehnlich waere."
    ),
)

# Manueller Fallback: aktuellen Suchstring committen (ohne Dropdown-Klick)
typed = ""
if sb_key in st.session_state and isinstance(st.session_state[sb_key], dict):
    typed = (st.session_state[sb_key].get("search") or "").strip()

col_send, col_hint = st.columns([1, 2])
with col_send:
    send_typed = st.button(
        "Getippte Frage an NL2SQL",
        type="primary",
        disabled=not bool(typed),
        help="Sendet den aktuellen Suchtext exakt so — ohne Katalog-Ersetzung.",
    )
with col_hint:
    if typed:
        preview = typed if len(typed) <= 80 else typed[:77] + "…"
        st.caption(f"Aktueller Suchtext: „{preview}“")

if send_typed and typed:
    source = "catalog" if _catalog_has(typed) else "free"
    send_to_nl2sql(typed, source=source)
    st.rerun()

# ── Ergebnis / NL2SQL-Payload ───────────────────────────────────────────
committed = (st.session_state.get("nl2sql_query") or "").strip()
if committed:
    source = st.session_state.get("nl2sql_source", "?")
    save_st = st.session_state.get("nl2sql_save_status")
    ts = st.session_state.get("nl2sql_ts", "")

    st.subheader("NL2SQL-Anfrage (final)")
    st.code(committed, language=None)
    st.caption(
        f"Quelle: **{'Katalog' if source == 'catalog' else 'freie Eingabe'}**"
        + (f" · {ts}" if ts else "")
    )

    if source == "free":
        if save_st == "added":
            st.success("Neue Frage wurde in den Katalog aufgenommen (JSON + Embeddings).")
        elif save_st == "exists":
            st.info("Frage war bereits im Katalog (case-insensitive).")
        elif save_st == "rejected":
            st.warning(
                "Nicht auto-gespeichert (zu kurz / unvollstaendig). "
                "NL2SQL erhielt die Frage trotzdem unveraendert."
            )
        elif save_st == "skipped":
            st.caption("Auto-Save aus — nur NL2SQL, kein Katalog-Eintrag.")

    # Manuell nachspeichern falls Auto-Save aus war
    if source == "free" and save_st in {"skipped", "rejected"} and _is_savable_question(
        committed
    ):
        if st.button("Jetzt in Katalog speichern"):
            st.session_state["nl2sql_save_status"] = _save_to_catalog(committed)
            st.rerun()

    # Aehnlichkeits-Hinweis (informativ, aendert die Query nicht)
    near = [
        s
        for s in _suggest(committed, k=min(5, top_k), mode=mode_key)
        if _norm(s.text) != _norm(committed)
    ]
    if near and source == "free":
        with st.expander("Aehnliche Katalogfragen (nur Info — nicht verwendet)"):
            st.table(
                [
                    {
                        "Vorschlag": s.text,
                        "Score": round(s.score, 3),
                        "Sem": round(s.semantic, 3),
                    }
                    for s in near
                ]
            )

elif choice:
    # Auswahl ohne submit_function-Pfad (z. B. Restored State)
    st.info(f"Auswahl im Feld: {choice}")


def _score_rows(suggestions) -> list[dict]:
    return [
        {
            "Text": s.text,
            "Final": round(s.score, 3),
            "Lex": round(s.lexical, 3),
            "Sem (raw)": round(s.semantic, 3),
        }
        for s in suggestions
    ]


with st.expander("Debug: Score-Aufschluesselung"):
    q = st.text_input("Testeingabe", value="wie viele beine hat ein Kamel")
    if q:
        st.table(_score_rows(_suggest(q, k=top_k, mode=mode_key)))

with st.expander("A/B Vergleich (Balanced vs Semantic First)", expanded=False):
    ab_query = st.text_input(
        "Vergleichs-Query",
        value="wie viele beine hat ein Kamel",
        key="ab_query",
    )
    if ab_query.strip():
        left, right = st.columns(2)
        with left:
            st.subheader("Balanced")
            st.table(_score_rows(_suggest(ab_query, k=top_k, mode="balanced")))
        with right:
            st.subheader("Semantic First")
            st.table(_score_rows(_suggest(ab_query, k=top_k, mode="semantic_first")))
