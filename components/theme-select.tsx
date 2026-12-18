"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { darkQuery, preference, themeKey } from "@/lib/theme";

function apply(value: string) {
  const dark = value === "dark" || (value === "system" && window.matchMedia?.(darkQuery).matches);
  document.documentElement.classList.toggle("dark", Boolean(dark));
}

export function ThemeSelect() {
  const control = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    const select = control.current!;
    const media = window.matchMedia?.(darkQuery);
    const refresh = () => apply(select.value);
    const sync = (value: string | null) => {
      select.value = preference(value);
      refresh();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === themeKey || event.key === null) sync(event.newValue);
    };
    try {
      sync(localStorage.getItem(themeKey));
    } catch {
      refresh();
    }
    media?.addEventListener("change", refresh);
    window.addEventListener("storage", storage);
    return () => {
      media?.removeEventListener("change", refresh);
      window.removeEventListener("storage", storage);
    };
  }, []);

  return (
    <label className="relative grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted focus-within:ring-2 focus-within:ring-ring" title="화면 테마">
      <SunIcon aria-hidden className="size-[18px] dark:hidden" />
      <MoonIcon aria-hidden className="hidden size-[18px] dark:block" />
      <select
        ref={control}
        aria-label="화면 테마"
        defaultValue="system"
        className="absolute inset-0 size-full cursor-pointer text-base opacity-0"
        onKeyDown={(event) => event.stopPropagation()}
        onChange={(event) => {
          const value = preference(event.currentTarget.value);
          apply(value);
          try {
            localStorage.setItem(themeKey, value);
          } catch {
            // 저장이 차단된 경우에도 현재 화면에서는 전환할 수 있다.
          }
        }}
      >
        <option value="system">기기 설정 따르기</option>
        <option value="light">라이트 모드</option>
        <option value="dark">다크 모드</option>
      </select>
    </label>
  );
}
