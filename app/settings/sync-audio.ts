// Downmix in the browser. Only the selected speech windows leave this device.
export async function decode(file: File, duration: number) {
  if (file.size > 100 * 1024 * 1024) throw Error("100MB 이하 음성을 선택하세요.");
  const context = new OfflineAudioContext(1, 1, 16000);
  const buffer = await context.decodeAudioData(await file.arrayBuffer());
  if (Math.abs(buffer.duration - duration) > 2)
    throw Error("영상과 음성 길이가 2초 넘게 다릅니다. 같은 원본을 선택하세요.");
  const mono = new Float32Array(buffer.length);
  for (let i = 0; i < buffer.numberOfChannels; i++) {
    const samples = buffer.getChannelData(i);
    for (let j = 0; j < mono.length; j++) mono[j] += samples[j] / buffer.numberOfChannels;
  }
  return mono;
}
export function wav(samples: Float32Array, from: number, to: number) {
  const data = samples.subarray(Math.round(from * 16000), Math.round(to * 16000));
  const buf = new ArrayBuffer(44 + 2 * data.length),
    v = new DataView(buf);
  function label(pos: number, s: string) {
    for (let i = 0; i < s.length; i++) v.setUint8(pos + i, s.charCodeAt(i));
  }
  label(0, "RIFF");
  v.setUint32(4, buf.byteLength - 8, true);
  label(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  label(36, "data");
  v.setUint32(40, 2 * data.length, true);
  data.forEach((n, i) => v.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, n)) * 32767), true));
  return new Blob([buf], { type: "audio/wav" });
}
