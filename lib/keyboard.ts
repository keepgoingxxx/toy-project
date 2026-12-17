/** True when the key press is meant for a text field (or another app shortcut), so a page shortcut should leave it alone. */
export function ignoreShortcut(e: KeyboardEvent) {
  if (e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return true;
  const target = e.target;
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("input, textarea, select"))
  );
}
