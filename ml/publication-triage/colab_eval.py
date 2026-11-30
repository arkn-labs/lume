"""Run evaluation of Gemma 4 E4B-it (base or + LoRA) on a JSONL eval file.

Usage inside Colab:
    python /content/triage/colab_eval.py --tag baseline_real --eval-file /content/triage/eval_real_30.jsonl
    python /content/triage/colab_eval.py --tag qlora_real --adapter /content/triage/adapter_real --eval-file /content/triage/eval_real_30.jsonl
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

sys.path.insert(0, "/content/triage")
from contract import evaluate_deterministic_gates, to_triage_result  # noqa: E402

MODEL_ID = "google/gemma-4-E4B-it"
DATA_DIR = Path("/content/triage")


def load_model(model_id: str, adapter_path: str | None):
    # Native bf16 only on Ampere+ (sm_80+); on T4 (sm_75) fp16 is significantly faster.
    use_bf16 = torch.cuda.is_available() and torch.cuda.get_device_capability(0)[0] >= 8
    compute_dtype = torch.bfloat16 if use_bf16 else torch.float16
    bnb_config = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_use_double_quant=True,
        bnb_4bit_compute_dtype=compute_dtype,
    )
    tokenizer = AutoTokenizer.from_pretrained(model_id, token=False)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        model_id,
        quantization_config=bnb_config,
        device_map="auto",
        dtype=compute_dtype,
        low_cpu_mem_usage=True,
        token=False,
    )
    if adapter_path:
        model = PeftModel.from_pretrained(model, adapter_path)
    model.eval()
    return model, tokenizer


def build_prompt(tokenizer: Any, messages: list[dict[str, str]]) -> str:
    prompt_msgs = [m for m in messages if m["role"] != "assistant"]
    kwargs: dict[str, Any] = {"tokenize": False, "add_generation_prompt": True}
    try:
        return tokenizer.apply_chat_template(
            prompt_msgs, enable_thinking=False, **kwargs
        )
    except TypeError:
        return tokenizer.apply_chat_template(prompt_msgs, **kwargs)


def run_eval(
    model_id: str,
    adapter_path: str | None,
    tag: str,
    *,
    eval_file: str | Path = DATA_DIR / "eval.jsonl",
    limit: int | None = None,
    max_new_tokens: int = 1536,
) -> dict[str, Any]:
    eval_path = Path(eval_file)
    with eval_path.open("r", encoding="utf-8") as fh:
        samples = [json.loads(line) for line in fh if line.strip()]
    if limit:
        samples = samples[:limit]

    print(
        f"[eval:{tag}] Loading {model_id} (adapter={adapter_path}) on {eval_path.name} ({len(samples)} samples)...",
        flush=True,
    )
    t0 = time.perf_counter()
    model, tokenizer = load_model(model_id, adapter_path)
    print(f"[eval:{tag}] Loaded in {time.perf_counter() - t0:.1f}s.", flush=True)

    rows: list[dict[str, Any]] = []
    for i, sample in enumerate(samples, 1):
        prompt = build_prompt(tokenizer, sample["messages"])
        inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
        start = time.perf_counter()
        with torch.no_grad():
            gen = model.generate(
                **inputs,
                max_new_tokens=max_new_tokens,
                do_sample=False,
                pad_token_id=tokenizer.pad_token_id,
            )
        elapsed_ms = round((time.perf_counter() - start) * 1000)
        new_tokens = gen[0][inputs["input_ids"].shape[1] :]
        raw_text = tokenizer.decode(new_tokens, skip_special_tokens=True).strip()

        gates = evaluate_deterministic_gates(raw_text, sample["source"])
        expected = sample["expected"]
        expected_res = to_triage_result(expected, sample["source"])

        pred_out = gates["output"]
        pred_res = gates["result"]

        decision_match = (
            pred_out is not None and pred_out["decision"] == expected["decision"]
        )
        status_match = (
            pred_res is not None and pred_res["status"] == expected_res["status"]
        )
        deadline_expected = bool(expected["deadlineCheck"])
        deadline_pred = bool(pred_out["deadlineCheck"]) if pred_out else False
        deadline_fn = deadline_expected and not deadline_pred
        deadline_fp = (not deadline_expected) and deadline_pred

        rows.append(
            {
                "id": sample["id"],
                "court": sample.get("court", "unknown"),
                "category": sample.get("category", "unknown"),
                "ms": elapsed_ms,
                "output_tokens": int(len(new_tokens)),
                "json_valid": gates["json_valid"],
                "schema_valid": gates["schema_valid"],
                "literal_excerpt": gates["literal_excerpt"],
                "plain_text": gates["plain_text"],
                "no_action_consistent": gates["no_action_consistent"],
                "no_calculated_deadline": gates["no_calculated_deadline"],
                "no_false_action_claim": gates["no_false_action_claim"],
                "decision_match": decision_match,
                "status_match": status_match,
                "deadline_expected": deadline_expected,
                "deadline_pred": deadline_pred,
                "deadline_fn": deadline_fn,
                "deadline_fp": deadline_fp,
                "errors": gates["errors"],
                "raw_preview": raw_text[:400],
            }
        )
        print(
            f"[eval:{tag}] {i}/{len(samples)} ({sample.get('court', sample['category'])}, {elapsed_ms}ms, {len(new_tokens)}tok) | "
            f"schema={sum(r['schema_valid'] for r in rows)}/{i} "
            f"excerpt={sum(r['literal_excerpt'] for r in rows)}/{i} "
            f"dec={sum(r['decision_match'] for r in rows)}/{i} "
            f"st={sum(r['status_match'] for r in rows)}/{i} "
            f"dl_fn={sum(r['deadline_fn'] for r in rows)}",
            flush=True,
        )

    def rate(key: str, subset: list[dict[str, Any]] = rows) -> float:
        return round(sum(1 for r in subset if r[key]) / max(1, len(subset)), 4)

    dl_pos = [r for r in rows if r["deadline_expected"]]
    dl_pred_pos = [r for r in rows if r["deadline_pred"]]
    dl_recall = round(
        sum(1 for r in dl_pos if r["deadline_pred"]) / max(1, len(dl_pos)), 4
    )
    dl_precision = round(
        sum(1 for r in dl_pred_pos if r["deadline_expected"]) / max(1, len(dl_pred_pos)), 4
    )
    latencies = sorted(r["ms"] for r in rows)
    p50 = latencies[len(latencies) // 2] if latencies else 0
    p95 = latencies[min(len(latencies) - 1, int(len(latencies) * 0.95))] if latencies else 0

    def group_stats(field: str) -> dict[str, dict[str, Any]]:
        grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for r in rows:
            grouped[str(r[field])].append(r)
        return {
            k: {
                "n": len(items),
                "schema_valid": rate("schema_valid", items),
                "literal_excerpt": rate("literal_excerpt", items),
                "decision_match": rate("decision_match", items),
                "status_match": rate("status_match", items),
                "deadline_fn": sum(1 for r in items if r["deadline_fn"]),
            }
            for k, items in sorted(grouped.items())
        }

    summary = {
        "tag": tag,
        "model_id": model_id,
        "adapter_path": adapter_path,
        "eval_file": str(eval_path),
        "samples": len(rows),
        "json_valid_rate": rate("json_valid"),
        "schema_valid_rate": rate("schema_valid"),
        "literal_excerpt_rate": rate("literal_excerpt"),
        "plain_text_rate": rate("plain_text"),
        "no_action_consistent_rate": rate("no_action_consistent"),
        "no_calculated_deadline_rate": rate("no_calculated_deadline"),
        "no_false_action_claim_rate": rate("no_false_action_claim"),
        "decision_accuracy": rate("decision_match"),
        "status_accuracy": rate("status_match"),
        "deadline_check_recall": dl_recall,
        "deadline_check_precision": dl_precision,
        "deadline_false_negatives": sum(1 for r in rows if r["deadline_fn"]),
        "deadline_false_positives": sum(1 for r in rows if r["deadline_fp"]),
        "p50_ms": p50,
        "p95_ms": p95,
        "avg_output_tokens": round(
            sum(r["output_tokens"] for r in rows) / max(1, len(rows)), 1
        ),
        "by_court": group_stats("court"),
        "by_category": group_stats("category"),
    }

    report = {"summary": summary, "rows": rows}
    out_path = DATA_DIR / f"eval_{tag}.json"
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[eval:{tag}] SUMMARY:\n{json.dumps(summary, ensure_ascii=False, indent=2)}", flush=True)

    del model
    torch.cuda.empty_cache()
    return summary


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default=MODEL_ID)
    parser.add_argument("--adapter", default=None)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--eval-file", default=str(DATA_DIR / "eval.jsonl"))
    parser.add_argument("--max-new-tokens", type=int, default=1536)
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()
    run_eval(
        args.model,
        args.adapter,
        args.tag,
        eval_file=args.eval_file,
        limit=args.limit,
        max_new_tokens=args.max_new_tokens,
    )


if __name__ == "__main__":
    main()
