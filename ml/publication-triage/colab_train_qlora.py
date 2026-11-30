"""QLoRA 4-bit NF4 fine-tuning of Gemma 4 E4B-it for summary.publication_triage.

Runs on Google Colab GPU (A100 / L4 / T4). Saves LoRA adapter and training metrics.
"""

from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path
from typing import Any

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")

import torch
from datasets import Dataset
from peft import LoraConfig
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from trl import SFTConfig, SFTTrainer

MODEL_ID = "google/gemma-4-E4B-it"
DATA_DIR = Path("/content/triage")


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    with path.open("r", encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


def format_for_sft(rows: list[dict[str, Any]], tokenizer: Any) -> Dataset:
    formatted = []
    for row in rows:
        msgs = row["messages"]
        try:
            text = tokenizer.apply_chat_template(
                msgs, tokenize=False, add_generation_prompt=False, enable_thinking=False
            )
        except TypeError:
            text = tokenizer.apply_chat_template(
                msgs, tokenize=False, add_generation_prompt=False
            )
        formatted.append({"text": text})
    return Dataset.from_list(formatted)


def run_train(
    *,
    train_file: str | Path = DATA_DIR / "train_real.jsonl",
    val_file: str | Path = DATA_DIR / "val_real.jsonl",
    output_dir: str | Path = DATA_DIR / "adapter_real",
    metrics_file: str | Path = DATA_DIR / "train_metrics_real.json",
    epochs: int = 2,
    lr: float = 2e-4,
    max_length: int | None = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    use_bf16 = torch.cuda.is_available() and torch.cuda.get_device_capability(0)[0] >= 8
    compute_dtype = torch.bfloat16 if use_bf16 else torch.float16
    gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"
    vram_gb = (
        torch.cuda.get_device_properties(0).total_memory / (1024**3)
        if torch.cuda.is_available()
        else 0.0
    )
    if max_length is None:
        max_length = 3072 if vram_gb >= 22 else 2048

    print(
        f"[train] GPU={gpu_name} ({vram_gb:.1f}GB) | bf16={use_bf16} | max_length={max_length} | model={MODEL_ID}",
        flush=True,
    )

    bnb_config = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_use_double_quant=True,
        bnb_4bit_compute_dtype=compute_dtype,
    )

    tokenizer = AutoTokenizer.from_pretrained(MODEL_ID, token=False)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token
    tokenizer.padding_side = "right"

    model = AutoModelForCausalLM.from_pretrained(
        MODEL_ID,
        quantization_config=bnb_config,
        device_map="auto",
        dtype=compute_dtype,
        low_cpu_mem_usage=True,
        token=False,
    )
    model.config.use_cache = False
    for param in model.parameters():
        param.requires_grad = False
    model.gradient_checkpointing_enable(
        gradient_checkpointing_kwargs={"use_reentrant": False}
    )
    model.enable_input_require_grads()

    lora_config = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=r".*language_model\.layers\.\d+\.(self_attn\.(q_proj|k_proj|v_proj|o_proj)|mlp\.(gate_proj|up_proj|down_proj))$",
    )

    train_rows = load_jsonl(Path(train_file))
    val_rows = load_jsonl(Path(val_file))
    train_ds = format_for_sft(train_rows, tokenizer)
    val_ds = format_for_sft(val_rows, tokenizer)
    print(f"[train] train={len(train_ds)} rows, val={len(val_ds)} rows", flush=True)

    per_device_bs = 4 if vram_gb >= 35 else 1
    grad_accum = max(1, 8 // per_device_bs)
    print(f"[train] batch={per_device_bs}, grad_accum={grad_accum}, epochs={epochs}", flush=True)

    out_path = Path(output_dir)
    sft_config = SFTConfig(
        output_dir=str(DATA_DIR / "checkpoints_real"),
        num_train_epochs=epochs,
        per_device_train_batch_size=per_device_bs,
        per_device_eval_batch_size=per_device_bs,
        gradient_accumulation_steps=grad_accum,
        learning_rate=lr,
        lr_scheduler_type="cosine",
        warmup_steps=10,
        logging_steps=10,
        eval_strategy="epoch",
        save_strategy="epoch",
        load_best_model_at_end=True,
        metric_for_best_model="eval_loss",
        bf16=use_bf16,
        fp16=False,
        optim="paged_adamw_8bit",
        max_length=max_length,
        dataset_text_field="text",
        report_to="none",
        seed=42,
    )

    trainer = SFTTrainer(
        model=model,
        args=sft_config,
        train_dataset=train_ds,
        eval_dataset=val_ds,
        peft_config=lora_config,
        processing_class=tokenizer,
    )

    train_result = trainer.train()
    eval_result = trainer.evaluate()

    out_path.mkdir(parents=True, exist_ok=True)
    trainer.model.save_pretrained(str(out_path))
    tokenizer.save_pretrained(str(out_path))

    metrics = {
        "gpu": gpu_name,
        "vram_gb": round(vram_gb, 1),
        "model_id": MODEL_ID,
        "train_file": str(train_file),
        "val_file": str(val_file),
        "train_samples": len(train_ds),
        "val_samples": len(val_ds),
        "max_length": max_length,
        "epochs": epochs,
        "train_runtime_sec": round(time.perf_counter() - t0, 1),
        "train_loss": train_result.training_loss,
        "eval_loss": eval_result.get("eval_loss"),
        "global_step": train_result.global_step,
    }
    Path(metrics_file).write_text(
        json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"\n[train] DONE:\n{json.dumps(metrics, ensure_ascii=False, indent=2)}", flush=True)

    del trainer, model
    torch.cuda.empty_cache()
    return metrics


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--train-file", default=str(DATA_DIR / "train_real.jsonl"))
    parser.add_argument("--val-file", default=str(DATA_DIR / "val_real.jsonl"))
    parser.add_argument("--output-dir", default=str(DATA_DIR / "adapter_real"))
    parser.add_argument("--metrics-file", default=str(DATA_DIR / "train_metrics_real.json"))
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--lr", type=float, default=2e-4)
    parser.add_argument("--max-length", type=int, default=None)
    args = parser.parse_args()
    run_train(
        train_file=args.train_file,
        val_file=args.val_file,
        output_dir=args.output_dir,
        metrics_file=args.metrics_file,
        epochs=args.epochs,
        lr=args.lr,
        max_length=args.max_length,
    )


if __name__ == "__main__":
    main()
