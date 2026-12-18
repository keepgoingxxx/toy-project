export const themeKey = "dictation-theme";
export const darkQuery = "(prefers-color-scheme: dark)";

export function preference(value: string | null) {
  return value === "dark" || value === "light" ? value : "system";
}

// 첫 화면이 그려지기 전에 저장값을 반영한다. 외부 입력을 스크립트에 삽입하지 않는다.
export const themeInit = `(function(){
  var mode;
  try { mode = localStorage.getItem("${themeKey}"); } catch {}
  var dark = mode === "dark" || (mode !== "light" && window.matchMedia && window.matchMedia("${darkQuery}").matches);
  document.documentElement.classList.toggle("dark", !!dark);
})();`;
