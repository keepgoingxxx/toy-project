import { cn } from "@/lib/utils";

/**
 * 'Gwi' (ear), the app mascot: a friendly ear listening to the sound waves on its left.
 * Colors come from theme tokens, so it follows light and dark mode.
 */
export function EarMascot({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden className={cn("size-8", className)} {...props}>
      {/* sound waves */}
      <path d="M13 26c-2.4 3.6-2.4 8.4 0 12" stroke="var(--primary)" strokeOpacity=".45" strokeWidth="3" strokeLinecap="round" />
      <path d="M6.5 21.5c-4.6 6.4-4.6 14.6 0 21" stroke="var(--primary)" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" />
      {/* ear */}
      <path
        d="M38 6c-11 0-19 8.2-19 18.6 0 6.2 2.6 9.6 5 12.8 2.2 3 3 5.4 3 9.6C27 53.2 31.4 58 37 58c5.4 0 9-3.6 9.6-8.6.4-3.2 1.8-5 4.4-7.8C54.6 37.8 57 33.4 57 25 57 14 49.2 6 38 6Z"
        fill="var(--primary)"
      />
      {/* inner fold */}
      <path
        d="M45 16.5c-1.8-1-3.8-1.5-6-1.5-6.6 0-11 4.6-11 10.6 0 3.4 1.4 5.6 3 7.4"
        stroke="var(--primary-foreground)"
        strokeOpacity=".55"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* face */}
      <circle cx="34" cy="40" r="2.2" fill="var(--primary-foreground)" />
      <circle cx="43" cy="40" r="2.2" fill="var(--primary-foreground)" />
      <path d="M35.5 46.2c1.6 1.6 4.4 1.6 6 0" stroke="var(--primary-foreground)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
