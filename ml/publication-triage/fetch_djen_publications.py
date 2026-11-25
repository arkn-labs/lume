"""Fetch 1,000 real public judicial publications from DJEN (comunicaapi.pje.jus.br).

Mirrors apps/web/src/lib/judicial/connectors/djen.ts normalization so that
training/eval inputs match production TriageSource 1:1.

Outputs:
    ml/publication-triage/.data/djen_real_1000.jsonl
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from typing import Any

API_URL = "https://comunicaapi.pje.jus.br/api/v1/comunicacao"
OUT_PATH = Path(__file__).resolve().parent / ".data" / "djen_real_1000.jsonl"

SOURCE_MIN_LEN = 120
SOURCE_MAX_LEN = 16_000

# Disjoint courts between train/val and held-out eval for honest generalization testing.
TRAIN_VAL_COURTS: list[tuple[str, int]] = [
    ("TJSP", 140),
    ("TJRJ", 120),
    ("TJMG", 120),
    ("TJPR", 110),
    ("TJRS", 110),
    ("TRF3", 90),
    ("TRT2", 90),
    ("TJGO", 70),
]  # 850 total

EVAL_COURTS: list[tuple[str, int]] = [
    ("TJSC", 35),
    ("TJBA", 35),
    ("TRF1", 30),
    ("TRT15", 25),
    ("TJCE", 25),
]  # 150 total

_SCRIPT_STYLE_RE = re.compile(r"<(script|style)\b[^>]*>[\s\S]*?</\1>", re.IGNORECASE)
_BR_RE = re.compile(r"<br\s*/?>", re.IGNORECASE)
_P_CLOSE_RE = re.compile(r"</p>|</tr>|</div>|</section>", re.IGNORECASE)
_TAG_RE = re.compile(r"<[^>]+>")
_SPACES_RE = re.compile(r"[ \t\u00a0]+")
_NEWLINES_RE = re.compile(r"\n{3,}")


def plain_text_from_gazette(value: str) -> str:
    """Mirror plainTextFromGazette() in apps/web/src/lib/judicial/connectors/djen.ts."""
    s = _SCRIPT_STYLE_RE.sub(" ", value)
    s = _BR_RE.sub("\n", s)
    s = _P_CLOSE_RE.sub("\n", s)
    s = _TAG_RE.sub(" ", s)
    s = html.unescape(s)
    s = _SPACES_RE.sub(" ", s)
    s = re.sub(r" *\n *", "\n", s)
    s = _NEWLINES_RE.sub("\n\n", s)
    return s.strip()


def pick(raw: dict[str, Any], *keys: str) -> str | None:
    for key in keys:
        val = raw.get(key)
        if isinstance(val, str):
            val = val.strip()
            if val:
                return val
        elif isinstance(val, (int, float)) and not isinstance(val, bool):
            return str(val)
    return None


def infer_revision_kind(raw: dict[str, Any]) -> str:
    declared = (
        pick(raw, "tipoComunicacao", "tipo_comunicacao", "situacao") or ""
    ).lower()
    if "errata" in declared or "retifica" in declared:
        return "errata"
    if "republica" in declared:
        return "republication"
    return "original"


def normalize_date(value: str | None) -> str | None:
    if not value:
        return None
    m = re.match(r"^(\d{4}-\d{2}-\d{2})", value)
    if m:
        return m.group(1)
    m = re.match(r"^(\d{2})/(\d{2})/(\d{4})$", value)
    if m:
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    return None


def fetch_page(
    court: str,
    page: int,
    date_start: str,
    date_end: str,
    *,
    per_page: int = 100,
    retries: int = 3,
) -> list[dict[str, Any]]:
    params = urllib.parse.urlencode(
        {
            "siglaTribunal": court,
            "dataDisponibilizacaoInicio": date_start,
            "dataDisponibilizacaoFim": date_end,
            "itensPorPagina": per_page,
            "pagina": page,
        }
    )
    url = f"{API_URL}?{params}"
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "Signum-Triage-Research/1.0 (public DJEN dataset)",
        },
    )
    for attempt in range(1, retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            items = data.get("items") or data.get("content") or data.get("data") or []
            return items if isinstance(items, list) else []
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            if attempt == retries:
                print(f"  [warn] {court} page {page} failed after {retries} attempts: {exc}", flush=True)
                return []
            wait = 1.5 * attempt
            time.sleep(wait)
    return []


def to_record(raw: dict[str, Any], court: str, split_hint: str) -> dict[str, Any] | None:
    raw_body = pick(raw, "texto", "textoComunicacao", "texto_comunicacao", "conteudo")
    if not raw_body:
        return None
    body = plain_text_from_gazette(raw_body)
    if not (SOURCE_MIN_LEN <= len(body) <= SOURCE_MAX_LEN):
        return None

    pub_id = pick(raw, "id", "numeroComunicacao", "hash")
    if not pub_id:
        return None

    cnj = pick(raw, "numeroprocessocommascara", "numero_processo", "numeroProcesso")
    organ = pick(raw, "nomeOrgao", "nome_orgao")
    classe = pick(raw, "nomeClasse", "nome_classe")
    comm_kind = pick(raw, "tipoComunicacao", "tipo_comunicacao")
    doc_kind = pick(raw, "tipoDocumento", "tipo_documento")
    made_on = normalize_date(
        pick(raw, "data_disponibilizacao", "dataDisponibilizacao", "datadisponibilizacao")
    )
    pub_on = normalize_date(pick(raw, "data_publicacao", "dataPublicacao"))

    # Synthesize neutral public case_name/case_description from public DJEN metadata (no private client data).
    case_name = (
        f"{classe} ({cnj})"
        if (classe and cnj)
        else (f"Processo {cnj}" if cnj else f"Publicação {court} #{pub_id}")
    )
    case_description = (
        f"{organ} ({court})." if organ else f"Processo em trâmite no {court}."
    )

    source = {
        "body": body,
        "revision_kind": infer_revision_kind(raw),
        "supersedes_id": None,
        "previous_body": None,
        "case_name": case_name[:200],
        "case_description": case_description[:300],
        "communication_kind": comm_kind,
        "document_kind": doc_kind,
        "made_available_on": made_on,
        "published_on": pub_on,
    }
    body_hash = hashlib.sha256(body.encode("utf-8")).hexdigest()[:16]
    return {
        "djen_id": str(pub_id),
        "body_hash": body_hash,
        "court": court,
        "split_hint": split_hint,
        "organ": organ,
        "classe": classe,
        "cnj": cnj,
        "source": source,
    }


def collect_court(
    court: str,
    target: int,
    split_hint: str,
    date_start: str,
    date_end: str,
    seen_ids: set[str],
    seen_hashes: set[str],
) -> list[dict[str, Any]]:
    collected: list[dict[str, Any]] = []
    # Cap per communication_kind so we don't get 100% Editais if a court dumps editais on page 1.
    kind_counts: Counter[str] = Counter()
    max_per_kind = max(target // 2, 25)
    overflow: list[dict[str, Any]] = []

    for page in range(1, 9):  # up to 800 raw items per court
        if len(collected) >= target:
            break
        items = fetch_page(court, page, date_start, date_end)
        if not items:
            break
        for raw in items:
            if not isinstance(raw, dict):
                continue
            rec = to_record(raw, court, split_hint)
            if not rec:
                continue
            if rec["djen_id"] in seen_ids or rec["body_hash"] in seen_hashes:
                continue
            seen_ids.add(rec["djen_id"])
            seen_hashes.add(rec["body_hash"])

            kind = (rec["source"]["communication_kind"] or "Outro").strip()
            if kind_counts[kind] < max_per_kind:
                collected.append(rec)
                kind_counts[kind] += 1
                if len(collected) >= target:
                    break
            else:
                overflow.append(rec)
        time.sleep(0.35)

    # Top up from overflow if we didn't reach target due to kind cap
    if len(collected) < target and overflow:
        need = target - len(collected)
        collected.extend(overflow[:need])

    print(
        f"[djen] {court:5s} ({split_hint:9s}): {len(collected):3d}/{target:3d} | kinds={dict(Counter((r['source']['communication_kind'] or 'Outro') for r in collected).most_common(4))}",
        flush=True,
    )
    return collected


def main() -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    today = date.today()
    date_end = today.isoformat()
    date_start = (today - timedelta(days=14)).isoformat()
    print(f"[djen] Fetching public DJEN publications from {date_start} to {date_end}...", flush=True)

    seen_ids: set[str] = set()
    seen_hashes: set[str] = set()
    all_records: list[dict[str, Any]] = []

    for court, target in TRAIN_VAL_COURTS:
        all_records.extend(
            collect_court(court, target, "train_val", date_start, date_end, seen_ids, seen_hashes)
        )
    for court, target in EVAL_COURTS:
        all_records.extend(
            collect_court(court, target, "eval", date_start, date_end, seen_ids, seen_hashes)
        )

    # Top up to exact 1000 if any court returned fewer than target
    if len(all_records) < 1000:
        missing = 1000 - len(all_records)
        print(f"[djen] Topping up {missing} extra publications from TJSP/TJMG...", flush=True)
        for court in ("TJSP", "TJMG", "TJRJ"):
            if missing <= 0:
                break
            extra = collect_court(court, missing, "train_val", date_start, date_end, seen_ids, seen_hashes)
            all_records.extend(extra)
            missing = 1000 - len(all_records)

    all_records = all_records[:1000]
    with OUT_PATH.open("w", encoding="utf-8") as fh:
        for rec in all_records:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")

    courts_summary = Counter(r["court"] for r in all_records)
    kinds_summary = Counter((r["source"]["communication_kind"] or "Outro") for r in all_records)
    splits_summary = Counter(r["split_hint"] for r in all_records)
    avg_len = round(sum(len(r["source"]["body"]) for r in all_records) / max(1, len(all_records)))
    print(f"\n[djen] SAVED {len(all_records)} publications to {OUT_PATH}")
    print(f"[djen] Splits: {dict(splits_summary)}")
    print(f"[djen] Courts: {dict(courts_summary)}")
    print(f"[djen] Kinds:  {dict(kinds_summary.most_common(10))}")
    print(f"[djen] Avg body length: {avg_len} chars")


if __name__ == "__main__":
    main()
