// 유튜브 원본 기준 초 단위 [첫 단어 시작, 끝, 다음 단어 시작, 끝, ...].
export function alignedEdges(text: string, value: unknown, start: number, end: number) {
  const count = text.trim().split(/\s+/).length;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    !Array.isArray(value) ||
    value.length !== count * 2 ||
    count > 100
  )
    return null;
  const edges: number[] = [];
  for (let i = 0; i < value.length; i += 2) {
    const a = value[i],
      b = value[i + 1];
    if (
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      a < 0 ||
      b - a < 0.025 ||
      b - a > 3 ||
      (i && (a < edges[i - 1] || a - edges[i - 1] > 3))
    )
      return null;
    edges.push(Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000);
  }
  if (Math.abs(edges[0] - start) > 0.25 || Math.abs(edges[edges.length - 1] - end) > 0.25) return null;
  return edges;
}
