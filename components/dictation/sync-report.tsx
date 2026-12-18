"use client";

import { useState } from "react";
import { recheck } from "@/app/videos/recheck";
import { Button } from "@/components/ui/button";
import { issues, type Issue, type ReviewResult } from "@/lib/practice/sync-report";
import { segment, type Trim } from "@/lib/practice/segment";
import type { PracticeVideo } from "@/lib/practice/videos";

type Props = {
  video: PracticeVideo;
  index: number;
  sync: number;
  trim: Trim;
  signedIn: boolean;
  listen: (value: Trim) => void;
  apply: (value: Trim) => void;
};

export function SyncReport({ video, index, sync, trim, signedIn, listen, apply }: Props) {
  const [issue, setIssue] = useState<Issue>("first");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [applied, setApplied] = useState(false);
  const line = video.sentences[index];
  const correction = result && "correction" in result ? result.correction : null;
  const current = segment(video, index, sync, trim);
  const candidate = correction && segment(video, index, sync, correction);
  const same =
    candidate && Math.abs(current.start - candidate.start) < 0.01 && Math.abs(current.end - candidate.end) < 0.01;
  async function submit() {
    setBusy(true);
    setApplied(false);
    setResult(null);
    try {
      const response = await recheck(video.id, index, line.start, line.end, issue);
      if ("correction" in response && response.correction && issue !== "text") {
        // 사용자가 건드리지 않은 반대쪽 경계는 기존 미세 보정을 유지한다.
        const value =
          issue === "first"
            ? { ...trim, start: response.correction.start }
            : { ...trim, end: response.correction.end };
        const after = segment(video, index, sync, value);
        const improves =
          issue === "first"
            ? after.start < current.start
            : issue === "last"
              ? after.end > current.end
              : after.end < current.end;
        if (!improves || after.end - after.start < 0.25) {
          setResult({ error: "신고한 방향으로 개선할 수 있는 구간을 찾지 못했어요. 현재 보정을 유지합니다." });
          return;
        }
        setResult({ correction: value });
      } else setResult(response);
    } catch {
      setResult({ error: "연결이 끊겼어요. 잠시 후 다시 시도해 주세요." });
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="-mt-2 text-sm"
      onKeyDown={(e) => {
        if (e.key === "Enter") e.stopPropagation();
      }}
    >
      <summary className="cursor-pointer text-muted-foreground">싱크가 안 맞아요</summary>
      {!signedIn ? (
        <p className="py-2">신고와 재분석은 로그인 후 이용할 수 있어요. 위에서 직접 조절할 수도 있어요.</p>
      ) : (
        <div className="mt-2 grid gap-2 rounded-xl bg-muted p-3">
          <label className="grid gap-1">
            어떤 문제가 있나요?
            <select
              className="w-full rounded-lg border bg-background p-2"
              value={issue}
              disabled={busy}
              onChange={(e) => {
                setIssue(e.target.value as Issue);
                setResult(null);
              }}
            >
              {Object.entries(issues).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-muted-foreground">
            영상 ID와 문장 위치, 오류 유형을 기록하고 이 구간만 AI로 다시 확인해요.
          </p>
          <Button type="button" size="sm" disabled={busy} onClick={submit}>
            {busy ? "음성 확인 중…" : "신고하고 재분석"}
          </Button>
          <div aria-live="polite">
            {result &&
              ("error" in result ? (
                <p>{result.error}</p>
              ) : result.heard ? (
                <details>
                  <summary className="cursor-pointer">대본과 다르게 들려요 · 정답과 인식 결과 보기</summary>
                  <p>기존 자막 · {line.text}</p>
                  <p>AI 인식 · {result.heard}</p>
                  <p>공유 자막과 채점 기준은 그대로 유지돼요.</p>
                </details>
              ) : !correction || !candidate ? (
                <p>신뢰할 만한 보정값을 찾지 못했어요. 기존 구간을 유지합니다.</p>
              ) : same ? (
                <p>
                  {applied
                    ? "이 기기에 적용했어요. 미세 조정에서 초기화할 수 있어요."
                    : "현재 구간과 분석 결과가 같아요."}
                </p>
              ) : (
                <div className="grid gap-2">
                  <p className="text-xs tabular-nums">
                    현재 {current.start.toFixed(2)}~{current.end.toFixed(2)}초 · 제안 {candidate.start.toFixed(2)}~
                    {candidate.end.toFixed(2)}초
                  </p>
                  <p className="text-xs">
                    비교 후 적용하면 이 기기의 문장 보정값을 교체합니다. 영상 전체 싱크는 유지돼요.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => listen(trim)}>
                      현재 듣기
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => listen(correction)}>
                      재분석 듣기
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        apply(correction);
                        setApplied(true);
                      }}
                    >
                      재분석 적용
                    </Button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </details>
  );
}
