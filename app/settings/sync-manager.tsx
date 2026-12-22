"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { YouTubePlayer, type PlayerHandle } from "@/components/dictation/youtube-player";
import { Button } from "@/components/ui/button";
import { segment, zeroTrim } from "@/lib/practice/segment";
import {
  windows,
  overlay,
  estimate,
  safeChanges,
  type Snapshot,
  type Engine,
  type Change,
} from "@/lib/practice/sync-plan";
import { loadSync, runWindow, publish } from "./sync-actions";
import { decode, wav } from "./sync-audio";

type Video = { id: string; title: string; durationSec: number; sentenceCount: number };
type Draft = Snapshot & { changes: Change[]; model: Engine; excluded: number[]; partial: boolean };
const toggle = <T,>(items: T[], item: T) =>
  items.includes(item) ? items.filter((x) => x !== item) : [...items, item];
const time = (s: number) => s.toFixed(3);
function plan(v: Video, s: Snapshot, model: Engine) {
  const jobs = windows(s.lines, v.durationSec, model === "gemini-transcribe-1");
  const seconds = jobs.reduce((sum, w) => sum + w.to - w.from, 0);
  const words = s.lines.reduce((sum, l) => sum + l.text.split(/\s+/).length, 0);
  return { jobs, price: estimate(model, seconds, words, jobs.length) };
}
export function SyncManager({ videos, configured }: { videos: Video[]; configured: boolean }) {
  const [model, setModel] = useState<Engine>("gemini-3.8-flash");
  const [selected, select] = useState<string[]>(videos.length ? [videos[0].id] : []);
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [queue, setQueue] = useState<Record<string, Snapshot>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [active, setActive] = useState("");
  const [busy, setBusy] = useState(false),
    [running, setRunning] = useState(false);
  const [pilot, setPilot] = useState(false);
  const [message, setMessage] = useState("");
  const cancel = useRef(false),
    player = useRef<PlayerHandle>(null);
  const audio = model === "gemini-transcribe-1";
  const list = videos.filter((v) => selected.includes(v.id));
  const ready = list.length > 0 && list.every((v) => queue[v.id]);
  const price = ready ? list.reduce((n, v) => n + plan(v, queue[v.id], model).price, 0) : 0;
  const video = videos.find((v) => v.id === active),
    draft = drafts[active];
  const chosen = draft?.changes.filter((c) => !draft.excluded.includes(c.index)) ?? [];
  const updated = video && draft ? overlay(draft.lines, chosen, video.durationSec) : null;
  const disabled = busy || !configured || !ready || list.some((v) => audio && !files[v.id]);
  function exportDraft() {
    if (!draft) return;
    const content = JSON.stringify({
      id: active,
      revision: draft.revision,
      model: draft.model,
      changes: chosen,
      partial: draft.partial,
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    link.download = active + "-sync.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  async function importDraft(file: File) {
    setBusy(true);
    try {
      if (file.size > 800000) throw Error();
      const data = JSON.parse(await file.text());
      const target = videos.find((v) => v.id === data.id);
      if (
        !target ||
        !["gemini-transcribe-1", "gemini-3.8-flash", "gemini-3.5-flash-lite"].includes(data.model) ||
        !Array.isArray(data.changes) ||
        !data.changes.length
      )
        throw Error();
      const snap = await loadSync(target.id);
      if (snap.revision !== data.revision || !overlay(snap.lines, data.changes, target.durationSec))
        throw Error();
      if (drafts[target.id] && !window.confirm("이 영상의 미승인 결과를 교체할까요?")) return;
      setDrafts((prev) => ({
        ...prev,
        [target.id]: {
          ...snap,
          model: data.model,
          changes: data.changes,
          partial: data.partial !== false,
          excluded: [],
        },
      }));
      setActive(target.id);
      setMessage("비교용 결과를 불러왔습니다. 아직 회원에게 적용되지 않았습니다.");
    } catch {
      setMessage("영상, 버전 또는 보정값이 맞지 않아 불러오지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }
  function choose(ids: string[]) {
    setFiles((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => ids.includes(id))));
    select(ids);
    setQueue({});
    setMessage("");
  }
  async function prepare() {
    setBusy(true);
    setMessage("기존 싱크를 불러오는 중입니다.");
    setQueue({});
    try {
      const fresh: Record<string, Snapshot> = {};
      for (const v of list) fresh[v.id] = await loadSync(v.id);
      setQueue(fresh);
      setMessage("비용을 확인한 뒤 분석을 시작하세요.");
    } catch {
      setMessage("목록을 다시 불러오거나 관리자 권한을 확인하세요.");
    } finally {
      setBusy(false);
    }
  }
  async function run() {
    if (disabled || (!pilot && list.length !== 1)) return;
    if (
      !window.confirm(
        list.length +
          "편을 개인 키로 분석합니다. 예상 $" +
          price.toFixed(4) +
          ". 기존 미승인 결과는 교체됩니다. 계속할까요?",
      )
    )
      return;
    setBusy(true);
    setRunning(true);
    cancel.current = false;
    let count = 0;
    try {
      for (const v of list) {
        if (cancel.current) break;
        const snap = queue[v.id],
          { jobs } = plan(v, snap, model);
        if (!jobs.length) {
          setMessage("분석할 구간이 없습니다.");
          return;
        }
        let samples: Float32Array | undefined;
        if (audio) {
          setMessage("선택한 음성을 준비하는 중입니다.");
          try {
            samples = await decode(files[v.id]!, v.durationSec);
          } catch {
            setMessage("같은 영상의 전체 음성 파일인지 확인하세요. 길이 차이는 2초 이내여야 합니다.");
            return;
          }
        }
        const all: Change[] = [];
        let done = 0;
        try {
          for (const [i, w] of jobs.entries()) {
            if (cancel.current) break;
            setMessage(`${count + 1}/${list.length}편 · ${v.title} · ${i + 1}/${jobs.length}구간`);
            const form = new FormData();
            if (samples) form.set("audio", wav(samples, w.from, w.to), "clip.wav");
            const result = await runWindow(v.id, snap.revision, model, i, form);
            if ("error" in result) {
              setMessage(result.error);
              return;
            }
            all.push(...result.changes);
            done++;
          }
        } finally {
          if (done) {
            const changes = safeChanges(snap.lines, all, v.durationSec).filter((c) => {
              const old = snap.lines[c.index];
              return (
                Math.abs(old.start - c.edges[0]) >= 0.001 || Math.abs(old.end - c.edges.at(-1)!) >= 0.001
              );
            });
            setDrafts((prev) => ({
              ...prev,
              [v.id]: { ...snap, changes, model, excluded: [], partial: done !== jobs.length },
            }));
            if (!count) setActive(v.id);
          }
        }
        if (done === jobs.length) count++;
      }
      setMessage(
        cancel.current
          ? "중단했습니다. 완료된 구간을 확인하세요."
          : count + "편 분석 완료. 아직 다른 회원에게 반영되지 않았습니다.",
      );
    } catch {
      setMessage("분석이 중단됐습니다. 연결과 로그인 상태를 확인하세요.");
    } finally {
      setBusy(false);
      setRunning(false);
      setQueue({});
    }
  }
  async function save(id: string, s: Snapshot, changes: Change[] | null) {
    if (
      !window.confirm(
        changes
          ? "선택한 " + changes.length + "문장의 싱크를 모든 회원에게 적용할까요?"
          : "이 영상의 직전 승인 상태로 복구할까요?",
      )
    )
      return;
    setBusy(true);
    try {
      if (!(await publish(id, s.revision, changes))) {
        setMessage("저장하지 못했습니다. 최신 싱크를 다시 조회하세요.");
        return;
      }
      setQueue({});
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (changes && !drafts[id]?.partial) setPilot(true);
      setMessage(
        changes ? "승인했습니다. 학습 화면을 새로고침하면 반영됩니다." : "직전 싱크로 복구했습니다.",
      );
    } catch {
      setMessage("저장 상태를 확인하려면 다시 조회하세요.");
    } finally {
      setBusy(false);
    }
  }
  function play(i: number, after: boolean) {
    if (!video || !draft) return;
    const rows = after ? updated : draft.lines;
    if (!rows) return;
    const range = segment({ durationSec: video.durationSec, sentences: rows }, i, 0, zeroTrim);
    player.current?.playSegment(range.start, range.end, 1);
  }
  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
      <Link href="/settings" className="text-sm underline">
        ← 설정
      </Link>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">영상 싱크 관리</h1>
        <p className="text-sm text-muted-foreground">
          한 편을 먼저 분석하고 원본과 비교하세요. 승인 시 문장 시간만 바뀌며 대본, 번역, 단어 뜻과 학습
          기록은 유지됩니다.
        </p>
      </header>
      {!configured && (
        <p role="alert">
          <Link href="/settings" className="underline">
            설정에서 개인 Gemini 키를 등록하세요.
          </Link>
        </p>
      )}
      <section className="space-y-4 rounded-xl border bg-card p-4">
        <label className="block font-semibold">
          분석 모델
          <select
            className="mt-2 block w-full rounded-md border bg-background p-2 text-sm"
            disabled={busy}
            value={model}
            onChange={(e) => {
              setModel(e.target.value as Engine);
              setFiles({});
              setQueue({});
            }}
          >
            <option value="gemini-3.8-flash">Gemini 3.8 Flash · YouTube</option>
            <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite · YouTube</option>
            <option value="gemini-transcribe-1">Gemini Transcribe 1 · 음성 파일</option>
          </select>
        </label>
        <p className="text-sm text-muted-foreground">
          {audio
            ? "업로드 권한이 있고 영상과 시작점이 같은 전체 음성(MP3, WAV 등)을 선택하세요. 구간별 음성을 Google에 전송합니다."
            : "YouTube 주소와 기존 영문 대본을 Google에 전송합니다. 별도 음성 파일은 필요 없습니다."}
        </p>
        {pilot && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => choose(list.length === videos.length ? [] : videos.map((v) => v.id))}
          >
            {list.length === videos.length ? "선택 해제" : "전체 선택"}
          </Button>
        )}
        {!videos.length && <p>자막 생성이 끝난 영상이 없습니다.</p>}
        <div className="max-h-80 divide-y overflow-auto">
          {videos.map((v) => (
            <div key={v.id} className="space-y-2 py-3">
              <label className="flex items-start gap-3">
                <input
                  type={pilot ? "checkbox" : "radio"}
                  name="video"
                  className="mt-1"
                  disabled={busy}
                  checked={selected.includes(v.id)}
                  onChange={() => choose(pilot ? toggle(selected, v.id) : [v.id])}
                />
                <span className="min-w-0 break-words">
                  {v.title}
                  <small className="block text-muted-foreground">
                    {v.sentenceCount}문장 · {Math.floor(v.durationSec / 60)}분 {v.durationSec % 60}초
                  </small>
                </span>
              </label>
              {audio && selected.includes(v.id) && (
                <input
                  type="file"
                  accept="audio/*"
                  aria-label={v.title + " 음성"}
                  disabled={busy}
                  className="w-full rounded-md border p-2 text-sm"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setFiles((prev) => ({ ...prev, [v.id]: f }));
                  }}
                />
              )}
              {queue[v.id]?.undo && (
                <Button variant="outline" disabled={busy} onClick={() => save(v.id, queue[v.id], null)}>
                  직전 싱크 복구
                </Button>
              )}
            </div>
          ))}
        </div>
        <Button disabled={busy || !list.length} variant="outline" onClick={prepare}>
          싱크 및 예상 비용 조회
        </Button>
        {ready && (
          <div className="space-y-2 rounded-lg bg-muted p-3 text-sm">
            <p className="font-semibold">
              {list.length}편 · 예상 비용 약 ${price.toFixed(4)}
            </p>
            <p>구간 중복을 포함한 추정치입니다. 실제 청구액은 토큰 수와 요금제에 따라 달라집니다.</p>
            {list.some((v) => !queue[v.id].available) && (
              <p role="alert">
                공유 저장소가 준비되지 않아 비교만 가능합니다. 새로고침하면 결과가 사라집니다.
              </p>
            )}
            <Button disabled={disabled} onClick={run}>
              개인 키로 {pilot ? "선택 영상" : "한 편"} 분석
            </Button>
          </div>
        )}
        {running && (
          <Button
            variant="outline"
            onClick={() => {
              cancel.current = true;
              setMessage("현재 요청 후 중단합니다.");
            }}
          >
            분석 중단
          </Button>
        )}
        <p role="status" className="text-sm">
          {message}
        </p>
      </section>
      <details className="rounded-xl border p-4 text-sm">
        <summary className="cursor-pointer">저장한 분석 결과 불러오기</summary>
        <p className="my-2">분석 결과 JSON 파일을 선택하면 유료 호출 없이 비교할 수 있습니다.</p>
        <input
          type="file"
          aria-label="분석 결과 JSON"
          accept=".json"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importDraft(file);
          }}
        />
      </details>
      {Object.keys(drafts).length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">싱크 비교</h2>
          <select
            className="w-full rounded-md border bg-background p-2"
            aria-label="비교할 영상"
            value={draft ? active : ""}
            onChange={(e) => setActive(e.target.value)}
          >
            {!draft && <option value="">결과 선택</option>}
            {videos
              .filter((v) => drafts[v.id])
              .map((v) => (
                <option value={v.id} key={v.id}>
                  {v.title}
                </option>
              ))}
          </select>
          {video && draft && (
            <>
              <p className="text-sm">
                {draft.model} · {draft.partial ? "일부 구간 · " : ""}변경 후보 {draft.changes.length}개 · 원본
                유지 {draft.lines.length - draft.changes.length}개
              </p>
              <Button variant="outline" disabled={busy || !updated || !chosen.length} onClick={exportDraft}>
                선택 결과 JSON 저장
              </Button>
              <p className="text-sm text-muted-foreground">
                미승인 결과는 새로고침하면 사라집니다. 보관하려면 먼저 저장하세요.
              </p>
              <div className="sticky top-14 z-10 bg-background py-2">
                <YouTubePlayer
                  key={video.id}
                  ref={player}
                  videoId={video.id}
                  className="mx-auto max-w-sm max-[480px]:mx-0"
                />
              </div>
              <ul className="divide-y rounded-xl border bg-card">
                {draft.changes.map((c) => {
                  const line = draft.lines[c.index],
                    on = !draft.excluded.includes(c.index);
                  return (
                    <li key={c.index} className="space-y-2 p-4">
                      <label className="flex gap-2">
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={busy}
                          onChange={() =>
                            setDrafts((prev) => ({
                              ...prev,
                              [active]: { ...draft, excluded: toggle(draft.excluded, c.index) },
                            }))
                          }
                        />
                        {c.index + 1}. {line.text}
                      </label>
                      <div className="flex flex-wrap gap-2 tabular-nums">
                        <Button size="sm" variant="outline" onClick={() => play(c.index, false)}>
                          ▶ 기존 {time(line.start)}–{time(line.end)}
                        </Button>
                        <Button size="sm" disabled={!on || !updated} onClick={() => play(c.index, true)}>
                          ▶ 보정 {time(c.edges[0])}–{time(c.edges.at(-1)!)}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {!updated && (
                <p role="alert">
                  선택을 변경해 이웃 문장과 겹쳤습니다. 함께 보정하거나 두 문장을 모두 해제하세요.
                </p>
              )}
              {!draft.available && <p>공유 저장소 연결 전에는 미리보기만 가능합니다.</p>}
              <div className="flex flex-wrap gap-2">
                {!pilot && !draft.partial && draft.changes.length > 0 && (
                  <Button variant="outline" disabled={busy} onClick={() => setPilot(true)}>
                    비교 완료 · 여러 영상 선택 허용
                  </Button>
                )}
                <Button
                  disabled={busy || !updated || !draft.available || !chosen.length}
                  onClick={() => save(active, draft, chosen)}
                >
                  선택한 {chosen.length}문장 전체 회원에게 적용
                </Button>
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}
