"""영어 받아쓰기 자막을 로컬 음성에 맞춰 검토한다. 원본은 변경하지 않는다."""

import argparse
import hashlib
import itertools
import json
import re
import subprocess
from pathlib import Path

import numpy as np

MODEL_HASH = "cd5040c147381580ed73258143dd8e0c28e800a09e74ee42ee2b3e8cb4d760a3"
ALPHABET = "____|ETAONIHSRDLUMWCFGYPBVK'XJQZ"


def emissions(audio, model):
    import onnxruntime as ort

    ort.disable_telemetry_events()
    if hashlib.sha256(Path(model).read_bytes()).hexdigest() != MODEL_HASH:
        raise ValueError("모델 버전 또는 파일 크기를 확인해 주세요.")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    session = ort.InferenceSession(
        str(model), options, providers=["CPUExecutionProvider"]
    )
    samples = np.frombuffer(audio, dtype="<i2").astype(np.float32) / 32768
    # 20ms 간격. 앞뒤 2초를 중복 분석하고 중앙부만 이어 붙인다.
    frames = (len(samples) - 400) // 320 + 1
    if frames < 10:
        raise ValueError("음성이 너무 짧습니다.")
    parts = []
    for start in range(0, frames, 800):
        left = max(0, start - 100)
        right = min(frames, start + 900)
        x = samples[left * 320 : right * 320 + 80]
        x = (x - x.mean()) / np.sqrt(x.var() + 1e-7)
        logits = session.run(None, {"input_values": x[None]})[0][0]
        parts.append(logits[start - left : start - left + 800])
    result = np.concatenate(parts)
    if result.shape != (frames, len(ALPHABET)) or not np.isfinite(result).all():
        raise ValueError("음향 모델 출력 오류")
    return result - np.logaddexp.reduce(result, axis=1, keepdims=True)


def path(logp, text):
    """CTC Viterbi. 0은 공백 상태이며 같은 글자가 연속될 때는 공백을 거친다."""
    tokens = np.zeros(len(text) * 2 + 1, dtype=int)
    tokens[1::2] = [ALPHABET.index(ch) for ch in text]
    skip = (tokens != 0) & (tokens != np.roll(tokens, 2))
    skip[:2] = False
    score = np.full(len(tokens), -np.inf)
    score[0] = 0
    back = np.zeros((len(logp), len(tokens)), dtype=np.uint8)
    for i, frame in enumerate(logp):
        best = score.copy()
        advance = score[:-1] > best[1:]
        best[1:][advance] = score[:-1][advance]
        back[i, 1:][advance] = 1
        jump = skip[2:] & (score[:-2] > best[2:])
        best[2:][jump] = score[:-2][jump]
        back[i, 2:][jump] = 2
        score = best + frame[tokens]
        # 창 가장자리에서 다른 문장이 들리더라도 첫 낱말과 끝 낱말에 강제로 붙이지 않는다.
        score[0] = best[0] + frame.max()
        score[-1] = best[-1] + frame.max()
    j = len(tokens) - 1 - int(score[-2] > score[-1])
    if not np.isfinite(score[j]):
        return None
    spans = [[] for _ in text]
    for i in reversed(range(len(logp))):
        if j % 2:
            spans[j // 2].append(i)
        j -= int(back[i, j])
    return spans


def align(rows, logp, offset=0):
    """대본 시간 = 오디오 시간 + offset. 긴 자료도 작은 구간 단위로 처리한다."""
    output = []
    start = 0
    while start < len(rows):
        stop = start + 1
        while stop < len(rows) and rows[stop]["end"] - rows[start]["start"] <= 18:
            stop += 1
        lo, hi = max(0, start - 1), min(len(rows), stop + 1)
        left = max(0, round((rows[lo]["start"] - offset - 0.8) * 50))
        right = min(len(logp), round((rows[hi - 1]["end"] - offset + 0.8) * 50))
        words = []
        for i in range(lo, hi):
            for word in re.findall(
                "[A-Z]+(?:'[A-Z]+)*", rows[i]["text"].upper().replace("’", "'")
            ):
                words.append((i, word))
        text = "|".join(w for _, w in words)
        block = logp[left:right]
        spans = (
            path(block, text)
            if text and len(text) <= 1200 and 0 < right - left <= 3000
            else None
        )
        cursor = 0
        by_line = {i: [] for i in range(start, stop)}
        if spans:
            for i, word in words:
                letters = spans[cursor : cursor + len(word)]
                evidence = [
                    np.exp(block[frames, ALPHABET.index(ch)].max())
                    for ch, frames in zip(word, letters)
                ]
                by_line.setdefault(i, []).append(
                    {
                        "word": word,
                        "first": round((left + letters[0][-1]) / 50 + offset, 3),
                        "last": round((left + letters[-1][0] + 1) / 50 + offset, 3),
                        "score": round(float(np.mean(evidence)), 3),
                    }
                )
                cursor += len(word) + 1
        for i in range(start, stop):
            found = by_line[i]
            row = rows[i]
            flags = []
            if not found or min(found[0]["score"], found[-1]["score"]) < 0.55:
                flags.append("weak")
            if re.search(r"\d", row["text"]):
                flags.append("number")
            if found and any(
                w["last"] - w["first"] > max(0.75, 0.17 * len(w["word"]))
                for w in (found[0], found[-1])
            ):
                flags.append("stretched")
            if found:
                if found[0]["first"] < row["start"] - 0.1:
                    flags.append("late-start")
                if found[-1]["last"] > row["end"] + 0.1:
                    flags.append("early-end")
                if (
                    found[0]["first"] > row["start"] + 0.7
                    or found[-1]["last"] < row["end"] - 0.7
                ):
                    flags.append("gap")
            output.append(
                {
                    "index": i,
                    "start": row["start"],
                    "end": row["end"],
                    "flags": flags,
                    "words": found,
                }
            )
        start = stop
    return output


def key(text):
    h = 2166136261
    for c in " ".join(re.findall("[a-z]+", text.lower())):
        h = ((h ^ ord(c)) * 16777619) & 0xFFFFFFFF
    return h


def candidates(rows, data, combine=False):
    refs = []
    for i, r in enumerate(data):
        for j in range(i, min(len(data), i + (4 if combine else 1))):
            group = data[i : j + 1]
            if any(
                set(row["flags"]) & {"number", "stretched", "weak"} for row in group
            ):
                continue
            words = [w for row in group for w in row["words"]]
            if (
                len(words) < 3
                or min(words[0]["score"], words[-1]["score"]) < 0.8
                or sum(w["score"] for w in words) / len(words) < 0.70
            ):
                continue
            if any(
                b["first"] < a["last"] or b["first"] - a["last"] > 2
                for a, b in itertools.pairwise(words)
            ):
                continue
            start, end = words[0]["first"] - 0.15, words[-1]["last"] + 0.18
            if (
                end - start > 15
                or abs(start - r["start"]) > 1.5
                or abs(end - group[-1]["end"]) > 1.5
            ):
                continue
            if not combine and max(abs(start - r["start"]), abs(end - r["end"])) < 0.24:
                continue
            text = " ".join(x["text"] for x in rows[i : j + 1])
            refs.append([key(text), round(start * 1000), round(end * 1000)])
    return refs


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("captions", type=Path)
    cli.add_argument("audio", type=Path)
    cli.add_argument("model", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--offset", type=float, default=0)
    cli.add_argument(
        "--combine",
        action="store_true",
        help="인접 자막을 최대 네 줄까지 합친 후보도 생성",
    )
    args = cli.parse_args()
    rows = json.loads(args.captions.read_text(encoding="utf-8"))["sentences"]
    if (
        not rows
        or not np.isfinite(args.offset)
        or any(not 0 <= r["start"] < r["end"] <= 600 for r in rows)
    ):
        cli.error("0~600초 범위의 영어 자막이 필요합니다.")
    audio = subprocess.check_output(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "fatal",
            "-protocol_whitelist",
            "file,pipe",
            "-i",
            str(args.audio.resolve()),
            "-t",
            "600",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "s16le",
            "-",
        ]
    )
    report = align(rows, emissions(audio, args.model), args.offset)
    with args.output.open("x", encoding="utf-8") as f:
        json.dump(
            {
                "offset": args.offset,
                "sentences": report,
                "candidates": candidates(rows, report, args.combine),
            },
            f,
            ensure_ascii=False,
            indent=2,
        )
    print(f"{len(report)}문장 중 {sum(bool(r['flags']) for r in report)}문장 확인 필요")


if __name__ == "__main__":
    main()
