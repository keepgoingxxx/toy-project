# eIho2S0ZahI 마지막 문장이 영상 길이를 넘음

- 증상: `lib/practice/videos.test.ts`의 "연습 영상 eIho2S0ZahI > 문장 구간은 순서대로 이어지고 영상 길이 안에 있다"가 실패합니다. `AssertionError: expected 420 to be greater than or equal to 420.95`
- 근거: `origin/main`(7184ebc) 기준 `lib/practice/data/eIho2S0ZahI.json`의 문장 끝 시각이 420.95초인데, `lib/practice/videos.ts`의 `durationSec`은 420입니다. user-video-transcription 작업은 이 파일들을 건드리지 않았습니다.
- 추정 원인: 영상 실제 길이가 420초보다 조금 길거나(421초 등), 전사 시간이 영상 끝을 넘었습니다.
- 해 본 것: 없음(다른 작업 범위).
- 다음 단계: 유튜브 플레이어 `getDuration()`으로 실제 길이를 확인해 `durationSec`을 고치거나, 마지막 문장의 `end`를 영상 길이로 자릅니다.
