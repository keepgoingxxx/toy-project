import { expect, test } from "vitest";
import { audioMatch } from "./audio-match";
import { segment } from "./segment";
import { VIDEOS } from "./videos";

test("기본 영상의 음성 후보는 현재 문장과 일치하고 저장 가능한 범위에 있다", () => {
  for (const video of VIDEOS) {
    let matched = 0;
    video.sentences.forEach((line,i) => {
      const trim = audioMatch(video,i);
      if (!trim) return;
      matched++;
      const bounds = segment(video,i,0,trim);
      expect(bounds.start).toBeGreaterThanOrEqual(0);
      expect(bounds.end).toBeLessThanOrEqual(video.durationSec);
      expect(bounds.end).toBeGreaterThan(bounds.start);
      expect(audioMatch({...video,sentences:[{...line,text:line.text+" changed"}]},0)).toBeNull();
    });
    expect(matched).toBeGreaterThan(0);
  }
});

test("영상 ID와 시각 범위가 다르면 대본이 같아도 제안하지 않는다", () => {
  const video = VIDEOS[1];
  const i = video.sentences.findIndex((_,i) => audioMatch(video,i));
  expect(audioMatch({...video,id:"other"},i)).toBeNull();
  const line = video.sentences[i];
  expect(audioMatch({...video,sentences:[{...line,start:line.start+5,end:line.end+5}]},0)).toBeNull();
});
