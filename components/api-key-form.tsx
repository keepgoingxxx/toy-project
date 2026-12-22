"use client";

import { useState } from "react";
import { clearKey, saveKey } from "@/app/settings/gemini";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function ApiKeyForm({ configured }: { configured: boolean }) {
  return <KeyEditor key={String(configured)} initialConfigured={configured} />;
}

function KeyEditor({ initialConfigured }: { initialConfigured: boolean }) {
  const [configured, setConfigured] = useState(initialConfigured);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function update(remove: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const error = remove ? await clearKey() : await saveKey(value);
      if (error) return setMessage(error);
      setValue("");
      setConfigured(!remove);
      setEditing(false);
      setMessage(remove ? "개인 키를 삭제했어요." : "개인 키를 확인하고 저장했어요.");
    } catch {
      setMessage("변경하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Gemini API 키</CardTitle>
        <CardDescription>
          {configured ? "개인 키 사용 중" : "기본 키 사용 중"} · 영상 자막 생성과 싱크 재분석에 사용해요.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          {configured && !editing ? (
            <div className="flex gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => {
                setMessage("");
                setEditing(true);
              }}>키 교체</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => update(true)}>
                키 삭제
              </Button>
            </div>
          ) : (
            <>
              <Field>
                <FieldLabel htmlFor="gemini_api_key">API 키</FieldLabel>
                <Input
                  id="gemini_api_key" type="password" autoComplete="off" spellCheck={false}
                  placeholder={configured ? "교체할 키 입력" : "Gemini API 키 붙여넣기"}
                  value={value} disabled={busy}
                  onChange={(event) => { setValue(event.target.value); setMessage(""); }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && value.trim() && !busy) void update(false);
                  }}
                />
                <FieldDescription>
                  이 브라우저의 세션 쿠키에 저장하고 로그아웃할 때 삭제해요.
                  개인 키의 할당량이 사용되며 Google 요금제에 따라 비용이 발생할 수 있어요.{" "}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">키 발급받기 ↗</a>
                </FieldDescription>
              </Field>
              <div className="flex gap-2">
                <Button type="button" disabled={busy || !value.trim()} onClick={() => update(false)}>
                  {busy ? "처리 중…" : configured ? "확인 후 교체" : "확인 후 저장"}
                </Button>
                {configured && (
                  <Button type="button" variant="outline" disabled={busy} onClick={() => {
                    setValue("");
                    setMessage("");
                    setEditing(false);
                  }}>취소</Button>
                )}
              </div>
            </>
          )}
          {message && <p role="status" className="text-sm">{message}</p>}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
