export type Cue = { start: number; end: number; text: string };

function parseTime(t: string) {
  const m = t.trim().match(/^(?:(\d+):)?(\d+):(\d+)[,.](\d+)$/);
  if (!m) throw new Error(`Bad SRT timestamp: ${t}`);
  const [, h = "0", min, s, ms] = m;
  return Number(h) * 3600 + Number(min) * 60 + Number(s) + Number(ms.padEnd(3, "0").slice(0, 3)) / 1000;
}

export function parseSrt(srt: string): Cue[] {
  return srt
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((block) => block.trim().split("\n"))
    .filter((lines) => lines.some((line) => line.includes("-->")))
    .map((lines) => {
      const i = lines.findIndex((line) => line.includes("-->"));
      const [start, end] = lines[i].split("-->").map(parseTime);
      return { start, end, text: lines.slice(i + 1).join(" ").replace(/\s+/g, " ").trim() };
    })
    .filter((cue) => cue.text);
}
