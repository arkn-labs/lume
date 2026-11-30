"""Distill summary.publication_triage labels from a frontier teacher model (e.g. Claude Opus 5.5).

Reads ml/publication-triage/.data/djen_real_1000.jsonl, runs the exact production
TRIAGE_INSTRUCTIONS + TriageSource prompt, applies strict rejection sampling via
contract.py's deterministic gates, and emits:
  - ml/publication-triage/.data/train_real.jsonl
  - ml/publication-triage/.data/val_real.jsonl
  - ml/publication-triage/.data/eval_real.jsonl
  - ml/publication-triage/.data/distill_rejected.jsonl

Supports:
  1. Anthropic Message Batches API (--mode batch: submit | status | collect) -> 50% cost reduction
  2. Live parallel distillation (--mode live) with incremental JSONL checkpoint/resume
  3. OpenAI-compatible endpoints (--provider openai --base-url ...)
  4. --dry-run to inspect payload, token estimates, and split counts without calling any API.

Examples:
  # Dry run (no API calls):
  python3 ml/publication-triage/distill_teacher.py --dry-run

  # Smoke test 10 publications live with Claude Opus 5.5:
  ANTHROPIC_API_KEY=... python3 ml/publication-triage/distill_teacher.py --mode live --limit 10

  # Full 1,000 publications via Anthropic Batches API (50% off):
  ANTHROPIC_API_KEY=... python3 ml/publication-triage/distill_teacher.py --mode batch --action submit
  ANTHROPIC_API_KEY=... python3 ml/publication-triage/distill_teacher.py --mode batch --action status
  ANTHROPIC_API_KEY=... python3 ml/publication-triage/distill_teacher.py --mode batch --action collect
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path
from typing import Any

from contract import TRIAGE_INSTRUCTIONS, evaluate_deterministic_gates

DATA_DIR = Path(__file__).resolve().parent / ".data"
DEFAULT_INPUT = DATA_DIR / "djen_real_1000.jsonl"
CACHE_PATH = DATA_DIR / "distill_cache.jsonl"
BATCH_STATE_PATH = DATA_DIR / "distill_batch_state.json"

ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_BATCH_URL = "https://api.anthropic.com/v1/messages/batches"
ANTHROPIC_VERSION = "2023-06-01"
DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5"

ALL_GATES = (
    "json_valid",
    "schema_valid",
    "literal_excerpt",
    "plain_text",
    "no_action_consistent",
    "no_calculated_deadline",
    "no_false_action_claim",
)


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


def anthropic_headers(api_key: str) -> dict[str, str]:
    return {
        "x-api-key": api_key,
        "anthropic-version": ANTHROPIC_VERSION,
        "content-type": "application/json",
    }


def build_anthropic_body(source: dict[str, Any], model: str, max_tokens: int) -> dict[str, Any]:
    return {
        "model": model,
        "max_tokens": max_tokens,
        "system": [
            {
                "type": "text",
                "text": TRIAGE_INSTRUCTIONS,
                "cache_control": {"type": "ephemeral"},
            }
        ],
        "messages": [
            {"role": "user", "content": json.dumps(source, ensure_ascii=False)}
        ],
    }


def http_json(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str],
    payload: dict[str, Any] | None = None,
    timeout: int = 90,
) -> dict[str, Any]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def extract_anthropic_text(resp: dict[str, Any]) -> str:
    blocks = resp.get("content") or []
    parts = [b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text"]
    return "\n".join(parts).strip()


def call_teacher_live(
    rec: dict[str, Any],
    *,
    provider: str,
    model: str,
    api_key: str,
    base_url: str | None,
    max_tokens: int,
    retries: int = 3,
) -> dict[str, Any]:
    source = rec["source"]
    for attempt in range(1, retries + 1):
        try:
            t0 = time.perf_counter()
            if provider == "anthropic":
                resp = http_json(
                    ANTHROPIC_API_URL,
                    method="POST",
                    headers=anthropic_headers(api_key),
                    payload=build_anthropic_body(source, model, max_tokens),
                )
                raw_text = extract_anthropic_text(resp)
                usage = resp.get("usage") or {}
            else:
                url = (base_url or "https://api.openai.com/v1").rstrip("/") + "/chat/completions"
                payload = {
                    "model": model,
                    "temperature": 0,
                    "max_tokens": max_tokens,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": TRIAGE_INSTRUCTIONS},
                        {"role": "user", "content": json.dumps(source, ensure_ascii=False)},
                    ],
                }
                resp = http_json(
                    url,
                    method="POST",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    payload=payload,
                )
                raw_text = (resp["choices"][0]["message"]["content"] or "").strip()
                usage = resp.get("usage") or {}
            return {
                "djen_id": rec["djen_id"],
                "teacher_model": model,
                "raw_text": raw_text,
                "usage": usage,
                "ms": round((time.perf_counter() - t0) * 1000),
                "error": None,
            }
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError) as exc:
            err_detail = str(exc)
            if isinstance(exc, urllib.error.HTTPError):
                try:
                    err_detail = f"HTTP {exc.code}: {exc.read().decode('utf-8')[:300]}"
                except Exception:
                    pass
            if attempt == retries:
                return {
                    "djen_id": rec["djen_id"],
                    "teacher_model": model,
                    "raw_text": "",
                    "usage": {},
                    "ms": 0,
                    "error": err_detail,
                }
            time.sleep(2.0 * attempt)
    raise RuntimeError("unreachable")


def build_final_splits(
    records: list[dict[str, Any]],
    distilled_by_id: dict[str, dict[str, Any]],
    *,
    val_ratio: float = 0.10,
    seed: int = 42,
) -> None:
    accepted_train_val: list[dict[str, Any]] = []
    accepted_eval: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    fail_reasons: Counter[str] = Counter()

    for rec in records:
        did = rec["djen_id"]
        entry = distilled_by_id.get(did)
        if not entry:
            continue
        if entry.get("error"):
            fail_reasons["api_error"] += 1
            rejected.append({"djen_id": did, "court": rec["court"], "error": entry["error"]})
            continue

        gates = evaluate_deterministic_gates(entry["raw_text"], rec["source"])
        failed = [k for k in ALL_GATES if not gates[k]]
        if failed:
            for k in failed:
                fail_reasons[k] += 1
            rejected.append(
                {
                    "djen_id": did,
                    "court": rec["court"],
                    "failed_gates": failed,
                    "errors": gates["errors"],
                    "raw_preview": entry["raw_text"][:500],
                }
            )
            continue

        cleaned = gates["output"]
        canonical_json = json.dumps(cleaned, ensure_ascii=False)
        category = (rec["source"].get("communication_kind") or "outro").strip().lower()
        sample = {
            "id": f"djen-{did}",
            "djen_id": did,
            "court": rec["court"],
            "category": category,
            "teacher_model": entry["teacher_model"],
            "source": rec["source"],
            "expected": cleaned,
            "messages": [
                {"role": "system", "content": TRIAGE_INSTRUCTIONS},
                {"role": "user", "content": json.dumps(rec["source"], ensure_ascii=False)},
                {"role": "assistant", "content": canonical_json},
            ],
        }
        if rec["split_hint"] == "eval":
            accepted_eval.append(sample)
        else:
            accepted_train_val.append(sample)

    rng = random.Random(seed)
    rng.shuffle(accepted_train_val)
    val_n = max(1, round(len(accepted_train_val) * val_ratio)) if accepted_train_val else 0
    val_rows = accepted_train_val[:val_n]
    train_rows = accepted_train_val[val_n:]

    for name, rows in (
        ("train_real.jsonl", train_rows),
        ("val_real.jsonl", val_rows),
        ("eval_real.jsonl", accepted_eval),
        ("distill_rejected.jsonl", rejected),
    ):
        path = DATA_DIR / name
        with path.open("w", encoding="utf-8") as fh:
            for row in rows:
                fh.write(json.dumps(row, ensure_ascii=False) + "\n")

    total_seen = len(train_rows) + len(val_rows) + len(accepted_eval) + len(rejected)
    pass_rate = (len(train_rows) + len(val_rows) + len(accepted_eval)) / max(1, total_seen)
    decisions = Counter(r["expected"]["decision"] for r in (train_rows + val_rows + accepted_eval))
    deadlines = sum(1 for r in (train_rows + val_rows + accepted_eval) if r["expected"]["deadlineCheck"])
    print(f"\n[distill] Rejection sampling pass rate: {pass_rate:.1%} ({total_seen - len(rejected)}/{total_seen})")
    print(f"[distill] Wrote train_real.jsonl={len(train_rows)}, val_real.jsonl={len(val_rows)}, eval_real.jsonl={len(accepted_eval)}, rejected={len(rejected)}")
    print(f"[distill] Decisions: {dict(decisions)} | deadlineCheck=True: {deadlines}")
    if fail_reasons:
        print(f"[distill] Rejection breakdown: {dict(fail_reasons)}")


def run_batch(
    records: list[dict[str, Any]],
    *,
    action: str,
    model: str,
    api_key: str,
    max_tokens: int,
) -> None:
    if action == "submit":
        cached = {r["djen_id"]: r for r in load_jsonl(CACHE_PATH) if not r.get("error")}
        pending = [r for r in records if r["djen_id"] not in cached]
        if not pending:
            print("[batch] All records already in cache; rebuilding splits.")
            build_final_splits(records, cached)
            return
        requests_payload = [
            {
                "custom_id": f"djen-{rec['djen_id']}",
                "params": build_anthropic_body(rec["source"], model, max_tokens),
            }
            for rec in pending
        ]
        resp = http_json(
            ANTHROPIC_BATCH_URL,
            method="POST",
            headers=anthropic_headers(api_key),
            payload={"requests": requests_payload},
            timeout=120,
        )
        state = {
            "batch_id": resp["id"],
            "model": model,
            "submitted": len(pending),
            "processing_status": resp.get("processing_status"),
            "created_at": resp.get("created_at"),
        }
        BATCH_STATE_PATH.write_text(json.dumps(state, indent=2), encoding="utf-8")
        print(f"[batch] Submitted {len(pending)} requests -> batch_id={resp['id']} (status={resp.get('processing_status')})")
        return

    if not BATCH_STATE_PATH.exists():
        sys.exit(f"No batch state found at {BATCH_STATE_PATH}. Run --mode batch --action submit first.")
    state = json.loads(BATCH_STATE_PATH.read_text(encoding="utf-8"))
    batch_id = state["batch_id"]
    info = http_json(f"{ANTHROPIC_BATCH_URL}/{batch_id}", headers=anthropic_headers(api_key))
    print(f"[batch] {batch_id} | status={info.get('processing_status')} | counts={info.get('request_counts')}")
    if action == "status":
        return

    if info.get("processing_status") != "ended":
        print("[batch] Not ended yet. Re-run --action collect once processing_status == 'ended'.")
        return
    results_url = info.get("results_url")
    if not results_url:
        sys.exit("[batch] No results_url returned by Anthropic.")

    req = urllib.request.Request(results_url, headers=anthropic_headers(api_key))
    with urllib.request.urlopen(req, timeout=180) as resp:
        raw_lines = resp.read().decode("utf-8").splitlines()

    cached = {r["djen_id"]: r for r in load_jsonl(CACHE_PATH)}
    with CACHE_PATH.open("a", encoding="utf-8") as fh:
        for line in raw_lines:
            if not line.strip():
                continue
            item = json.loads(line)
            did = item["custom_id"].removeprefix("djen-")
            result = item.get("result") or {}
            if result.get("type") == "succeeded":
                msg = result["message"]
                entry = {
                    "djen_id": did,
                    "teacher_model": state["model"],
                    "raw_text": extract_anthropic_text(msg),
                    "usage": msg.get("usage") or {},
                    "ms": 0,
                    "error": None,
                }
            else:
                entry = {
                    "djen_id": did,
                    "teacher_model": state["model"],
                    "raw_text": "",
                    "usage": {},
                    "ms": 0,
                    "error": json.dumps(result, ensure_ascii=False)[:300],
                }
            cached[did] = entry
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")

    build_final_splits(records, cached)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--mode", choices=("batch", "live"), default="batch")
    parser.add_argument("--action", choices=("submit", "status", "collect"), default="submit")
    parser.add_argument("--provider", choices=("anthropic", "openai"), default="anthropic")
    parser.add_argument("--model", default=DEFAULT_ANTHROPIC_MODEL)
    parser.add_argument("--base-url", default=None)
    parser.add_argument("--max-tokens", type=int, default=4096)
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    records = load_jsonl(args.input)
    if not records:
        sys.exit(f"Input file empty or missing: {args.input}")
    if args.limit:
        records = records[: args.limit]

    if args.dry_run:
        cached = {r["djen_id"] for r in load_jsonl(CACHE_PATH)}
        pending = [r for r in records if r["djen_id"] not in cached]
        est_input_chars = sum(len(json.dumps(r["source"], ensure_ascii=False)) for r in pending)
        est_input_tokens = est_input_chars // 4 + len(pending) * (len(TRIAGE_INSTRUCTIONS) // 4)
        est_output_tokens = len(pending) * 350
        splits = Counter(r["split_hint"] for r in pending)
        print(f"[dry-run] Input: {args.input} ({len(records)} total, {len(cached)} cached, {len(pending)} pending)")
        print(f"[dry-run] Pending splits: {dict(splits)}")
        print(f"[dry-run] Model: {args.provider}/{args.model} | Mode: {args.mode}")
        print(f"[dry-run] Estimated tokens: ~{est_input_tokens:,} input + ~{est_output_tokens:,} output")
        return

    api_key = (
        os.environ.get("ANTHROPIC_API_KEY")
        if args.provider == "anthropic"
        else os.environ.get("OPENAI_API_KEY")
    )
    if not api_key:
        env_name = "ANTHROPIC_API_KEY" if args.provider == "anthropic" else "OPENAI_API_KEY"
        sys.exit(f"Defina {env_name} no ambiente para executar a destilação.")

    if args.mode == "batch":
        if args.provider != "anthropic":
            sys.exit("--mode batch é suportado para --provider anthropic; use --mode live para openai.")
        run_batch(records, action=args.action, model=args.model, api_key=api_key, max_tokens=args.max_tokens)
        return

    cached = {r["djen_id"]: r for r in load_jsonl(CACHE_PATH) if not r.get("error")}
    pending = [r for r in records if r["djen_id"] not in cached]
    print(f"[live] {len(records)} total | {len(cached)} cached | {len(pending)} to distill via {args.provider}/{args.model}", flush=True)

    done = 0
    with CACHE_PATH.open("a", encoding="utf-8") as fh, concurrent.futures.ThreadPoolExecutor(
        max_workers=args.concurrency
    ) as pool:
        futs = {
            pool.submit(
                call_teacher_live,
                rec,
                provider=args.provider,
                model=args.model,
                api_key=api_key,
                base_url=args.base_url,
                max_tokens=args.max_tokens,
            ): rec
            for rec in pending
        }
        for fut in concurrent.futures.as_completed(futs):
            entry = fut.result()
            cached[entry["djen_id"]] = entry
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
            fh.flush()
            done += 1
            if done % 10 == 0 or done == len(pending):
                errs = sum(1 for v in cached.values() if v.get("error"))
                print(f"[live] {done}/{len(pending)} done | api_errors={errs}", flush=True)

    build_final_splits(records, cached)


if __name__ == "__main__":
    main()
