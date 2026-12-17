import type { ReactNode } from "react";

/** One content column under the site header, shared by every dictation screen. */
export function PageColumn({ children }: { children: ReactNode }) {
  return (
    <main lang="ko" className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 pt-4">
      {children}
    </main>
  );
}

/** Primary actions pinned to the bottom edge, within thumb reach. */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 mt-auto flex gap-2 bg-background pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {children}
    </div>
  );
}
