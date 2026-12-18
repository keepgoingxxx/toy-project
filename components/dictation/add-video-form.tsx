"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";

import { type AddVideoError, addVideo } from "@/app/videos/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { parseVideoId } from "@/lib/transcription/youtube-id";
import { cn } from "@/lib/utils";

import { loadApi } from "./youtube-player";

const MESSAGES: Record<AddVideoError, string> = {
  invalid: "유튜브 영상 주소를 확인해 주세요",
  too_long: "10분 이하 영상만 추가할 수 있어요",
  unplayable: "이 영상은 앱에서 재생할 수 없어요",
  blocked: "이 계정은 영상 분석이 중지돼 있어요.",
  login: "로그인이 끝났어요. 다시 로그인해 주세요",
};

/**
 * Loads the video in a player that never plays, only to learn its length and
 * whether YouTube lets other sites embed it. Resolves to null when it can't.
 */
async function probeDuration(videoId: string, signal: AbortSignal): Promise<number | null> {
  const YT = await loadApi();
  if (signal.aborted) return null;
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:320px;height:180px;";
  const el = document.createElement("div");
  host.append(el);
  document.body.append(host);
  let player: InstanceType<typeof YT.Player> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    return await new Promise<number | null>((resolve) => {
      const fail = () => resolve(null);
      cancel = fail;
      signal.addEventListener("abort", cancel, { once: true });
      timeout = setTimeout(cancel, 15_000);
      let tries = 0;
      const read = () => {
        if (signal.aborted || !host.isConnected) return;
        try {
          const seconds = player?.getDuration() ?? 0;
          if (seconds > 0 && Number.isFinite(seconds)) resolve(seconds);
          else if (++tries >= 22) fail();
          else retry = setTimeout(read, 150);
        } catch {
          fail();
        }
      };
      player = new YT.Player(el, {
        videoId,
        width: "320",
        height: "180",
        playerVars: { origin: window.location.origin },
        events: { onReady: read, onError: cancel },
      });
    });
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    clearTimeout(timeout);
    clearTimeout(retry);
    try {
      player?.destroy();
    } finally {
      host.remove();
    }
  }
}

type Props = { signedIn: boolean; videos: readonly { id: string }[] };

export function AddVideoForm({ signedIn, videos }: Props) {
  if (!signedIn) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-3xl bg-card p-4 shadow-xs ring-1 ring-foreground/8">
        <p className="text-[13px] text-muted-foreground">로그인하면 보고 싶은 영상을 추가할 수 있어요</p>
        <Link href="/auth/login?next=/" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}>
          로그인
        </Link>
      </div>
    );
  }

  return <SignedInForm videos={videos} />;
}

function SignedInForm({ videos }: Pick<Props, "videos">) {
  const router = useRouter();
  const probe = useRef<AbortController | null>(null);
  useEffect(() => () => probe.current?.abort(), []);
  const [input, setInput] = useState("");
  const [error, setError] = useState<AddVideoError | null>(null);
  const [checking, setChecking] = useState(false);
  const [pending, startTransition] = useTransition();
  const busy = checking || pending;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !input.trim()) return;
    setError(null);
    const id = parseVideoId(input);
    if (!id) {
      setError("invalid");
      return;
    }
    if (videos.some((video) => video.id === id)) {
      startTransition(() => router.push(`/videos/${id}`));
      return;
    }
    setChecking(true);
    const controller = new AbortController();
    probe.current = controller;
    const duration = await probeDuration(id, controller.signal).catch(() => null);
    if (controller.signal.aborted) return;
    probe.current = null;
    setChecking(false);
    startTransition(async () => {
      // Success redirects to the video; only errors come back.
      const result = await addVideo(input, duration ?? 0);
      if (result?.error) setError(result.error);
    });
  };

  return (
    <form onSubmit={submit}>
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor="video-url">영상 주소로 추가</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="video-url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://youtu.be/..."
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            disabled={busy}
          />
          <Button type="submit" disabled={busy || !input.trim()} className="shrink-0">
            {busy ? "확인 중" : "추가"}
          </Button>
        </div>
        {error && <FieldError>{MESSAGES[error]}</FieldError>}
      </Field>
    </form>
  );
}
