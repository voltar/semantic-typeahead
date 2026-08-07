"""
Offline-Eval fuer den semantischen Type-Ahead.

    python eval_typeahead.py
    python eval_typeahead.py --mode both
    python eval_typeahead.py --mode balanced --full-scan
    python eval_typeahead.py --mode semantic_first --tau-sem 0.55

Metriken: hit@k, MRR, Latenz p50/p95; optional beide Modes + Threshold-Varianten.
"""

from __future__ import annotations

import argparse
import json
import statistics
import time
from pathlib import Path
from typing import Optional

from semantic_typeahead import SemanticTypeahead


def _norm(s: str) -> str:
    return (s or "").casefold()


def is_gold_hit(suggestion: str, case: dict) -> bool:
    hay = _norm(suggestion)
    gold_any = case.get("gold_any") or []
    if gold_any and any(_norm(g) == hay for g in gold_any):
        return True
    if gold_any and any(_norm(g) in hay or hay in _norm(g) for g in gold_any):
        return True
    gold_contains = case.get("gold_contains") or case.get("gold") or []
    if gold_contains and all(_norm(g) in hay for g in gold_contains if g):
        return True
    return False


def first_gold_rank(suggestions: list[str], case: dict) -> int | None:
    for i, s in enumerate(suggestions, start=1):
        if is_gold_hit(s, case):
            return i
    return None


def run_suite(
    engine: SemanticTypeahead,
    cases: list[dict],
    k: int,
    *,
    mode: str = "balanced",
    semantic_threshold: Optional[float] = None,
    final_threshold: Optional[float] = None,
    semantic_full_scan: Optional[bool] = None,
    contains_boost: float = 0.12,
    repeats: int = 3,
) -> dict:
    engine.suggest(
        "warmup",
        k=k,
        mode=mode,
        semantic_full_scan=semantic_full_scan,
    )

    per_case: list[dict] = []
    latencies_ms: list[float] = []
    hits = 0
    rr_sum = 0.0
    by_kind: dict[str, list[bool]] = {}

    for case in cases:
        q = case["query"]
        kind = case.get("kind", "other")

        times: list[float] = []
        last_texts: list[str] = []
        for _ in range(repeats):
            t0 = time.perf_counter()
            sug = engine.suggest(
                q,
                k=k,
                mode=mode,
                semantic_threshold=semantic_threshold,
                final_threshold=final_threshold,
                contains_boost=contains_boost,
                semantic_full_scan=semantic_full_scan,
            )
            times.append((time.perf_counter() - t0) * 1000.0)
            last_texts = [s.text for s in sug]
        med_ms = statistics.median(times)
        latencies_ms.append(med_ms)

        rank = first_gold_rank(last_texts, case)
        hit = rank is not None
        if hit:
            hits += 1
            rr_sum += 1.0 / float(rank)

        by_kind.setdefault(kind, []).append(hit)
        per_case.append(
            {
                "id": case.get("id", q),
                "query": q,
                "kind": kind,
                "hit": hit,
                "rank": rank,
                "latency_ms": round(med_ms, 2),
                "top": last_texts,
            }
        )

    n = max(1, len(cases))
    lat_sorted = sorted(latencies_ms)
    p50 = lat_sorted[len(lat_sorted) // 2]
    p95 = lat_sorted[
        min(len(lat_sorted) - 1, int(round(0.95 * (len(lat_sorted) - 1))))
    ]

    kind_stats = {
        kind: {
            "n": len(flags),
            "hit_at_k": sum(flags) / len(flags) if flags else 0.0,
        }
        for kind, flags in sorted(by_kind.items())
    }

    return {
        "n": len(cases),
        "k": k,
        "mode": mode,
        "semantic_threshold": semantic_threshold,
        "final_threshold": final_threshold,
        "semantic_full_scan": semantic_full_scan,
        "hit_at_k": hits / n,
        "mrr": rr_sum / n,
        "latency_ms": {
            "p50": round(p50, 2),
            "p95": round(p95, 2),
            "mean": round(statistics.fmean(latencies_ms), 2),
        },
        "by_kind": kind_stats,
        "cases": per_case,
    }


def _line(name: str, res: dict) -> str:
    return (
        f"  {name:18s}  hit@{res['k']}={res['hit_at_k']:.3f}  "
        f"MRR={res['mrr']:.3f}  "
        f"lat p50={res['latency_ms']['p50']:.1f}ms  "
        f"p95={res['latency_ms']['p95']:.1f}ms"
    )


def _print_misses(res: dict, limit: int = 8) -> None:
    misses = [c for c in res["cases"] if not c["hit"]]
    if not misses:
        print("  (keine Misses)")
        return
    print(f"  Misses ({len(misses)}):")
    for c in misses[:limit]:
        print(f"    [{c['id']}] q={c['query']!r}")
        for i, t in enumerate(c["top"][:3], 1):
            print(f"        {i}. {t}")


def main() -> None:
    ap = argparse.ArgumentParser(description="Eval semantic typeahead")
    ap.add_argument("--catalog", type=Path, default=Path("it_nl2sql_fragen.json"))
    ap.add_argument("--cases", type=Path, default=Path("eval_cases.json"))
    ap.add_argument("--cache-dir", type=Path, default=Path(".cache/embeddings"))
    ap.add_argument("--model", default="intfloat/multilingual-e5-small")
    ap.add_argument("--k", type=int, default=8)
    ap.add_argument("--repeats", type=int, default=3)
    ap.add_argument(
        "--mode",
        choices=("balanced", "semantic_first", "both"),
        default="both",
    )
    ap.add_argument(
        "--full-scan",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Full-scan (default True, wie App). --no-full-scan = Union-Pool.",
    )
    ap.add_argument("--tau-sem", type=float, default=None, help="Roh-Cosinus-Threshold")
    ap.add_argument("--tau-final", type=float, default=None, help="Final-Score-Threshold")
    ap.add_argument("--contains-boost", type=float, default=0.12)
    ap.add_argument(
        "--out",
        type=Path,
        default=Path(".cache/eval_last.json"),
    )
    args = ap.parse_args()

    texts = json.loads(args.catalog.read_text(encoding="utf-8"))
    cases = json.loads(args.cases.read_text(encoding="utf-8"))

    print(f"Katalog: {len(texts)} Texte | Cases: {len(cases)} | k={args.k}")
    print(f"Modell:  {args.model}")
    print(f"Cache:   {args.cache_dir}")
    print(f"Full-scan default: {args.full_scan}")

    t0 = time.perf_counter()
    engine = SemanticTypeahead(
        texts,
        model_name=args.model,
        cache_dir=args.cache_dir,
        semantic_full_scan=args.full_scan,
    )
    load_ms = (time.perf_counter() - t0) * 1000.0
    print(
        f"Load:    {load_ms:.0f} ms | cache_hit={engine.cache_hit} | "
        f"n={len(engine.texts)} dim={engine._emb.shape}"
    )

    modes = (
        ["balanced", "semantic_first"] if args.mode == "both" else [args.mode]
    )
    results: dict[str, dict] = {}

    print()
    print("=== Modes (App-Defaults) ===")
    for mode in modes:
        res = run_suite(
            engine,
            cases,
            k=args.k,
            mode=mode,
            semantic_threshold=args.tau_sem,
            final_threshold=args.tau_final,
            semantic_full_scan=args.full_scan,
            contains_boost=args.contains_boost,
            repeats=args.repeats,
        )
        results[mode] = res
        print(_line(mode, res))
        for kind, st in res["by_kind"].items():
            print(f"           {kind:12s} n={st['n']:2d} hit={st['hit_at_k']:.3f}")
        _print_misses(res)

    # Ablation nur wenn balanced mitlaeuft
    if "balanced" in modes:
        print()
        print("=== Ablation (balanced weights) ===")
        saved_w, saved_r = engine.max_semantic_weight, engine.ramp_chars
        engine.max_semantic_weight = 0.0
        lex_only = run_suite(
            engine,
            cases,
            k=args.k,
            mode="balanced",
            semantic_full_scan=args.full_scan,
            repeats=max(1, args.repeats - 1),
        )
        engine.max_semantic_weight = 1.0
        engine.ramp_chars = 1
        sem_heavy = run_suite(
            engine,
            cases,
            k=args.k,
            mode="balanced",
            semantic_full_scan=args.full_scan,
            repeats=max(1, args.repeats - 1),
        )
        engine.max_semantic_weight, engine.ramp_chars = saved_w, saved_r
        print(_line("lex-only", lex_only))
        print(_line("sem-heavy", sem_heavy))
        results["lex_only"] = {kk: vv for kk, vv in lex_only.items() if kk != "cases"}
        results["sem_heavy"] = {kk: vv for kk, vv in sem_heavy.items() if kk != "cases"}

        # Union-Pool vs Full-Scan
        if args.full_scan:
            pool_res = run_suite(
                engine,
                cases,
                k=args.k,
                mode="balanced",
                semantic_full_scan=False,
                repeats=max(1, args.repeats - 1),
            )
            print(_line("union-pool", pool_res))
            results["union_pool"] = {
                kk: vv for kk, vv in pool_res.items() if kk != "cases"
            }

    payload = {
        "load_ms": round(load_ms, 2),
        "cache_hit": engine.cache_hit,
        "catalog_size": len(engine.texts),
        "args": {
            "mode": args.mode,
            "full_scan": args.full_scan,
            "tau_sem": args.tau_sem,
            "tau_final": args.tau_final,
            "k": args.k,
        },
        "results": {
            name: (
                res
                if name in modes
                else res
            )
            for name, res in results.items()
        },
    }
    # Vollstaendige Case-Listen nur fuer Modes behalten
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print()
    print(f"Details -> {args.out}")


if __name__ == "__main__":
    main()
