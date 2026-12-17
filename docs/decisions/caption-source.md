# 자막 출처

## Decisions

- 앱은 유튜브에서 자막 텍스트를 가져오지 않습니다. YouTube Data API `captions.download`, 공개 문서에 없는 자막 엔드포인트, 페이지 스크래핑, 다른 서비스가 스크래핑해 둔 자막을 모두 쓰지 않습니다.
- 문장의 원본은 연습 영상마다 미리 준비한, 시간 정보가 있는 전체 영어 자막 파일입니다. 쓸 권한이 있는 자막만 씁니다. 예를 들면 직접 올린 영상의 자막, CC BY 영상, 제작자가 공개한 스크립트입니다.
- 단어 뜻처럼 문장에 딸린 자료도 준비 단계에서 만들어 둡니다. 앱이 실행 중에 자막이나 뜻을 만들어 내지 않습니다.

## Boundaries

- 영상 재생 방식(IFrame Player API embed)은 이 결정과 별개입니다. 플레이어는 연습 중에도 가리거나 숨기지 않습니다.
- 연습 영상을 늘리려면 그 영상의 자막 파일을 새로 준비해야 합니다. 이 결정은 사용자가 아무 영상이나 고르는 기능을 허용하지 않습니다.
- AI 평가(피드백)를 쓸지는 이 결정이 정하지 않습니다.

## Why

다른 사람이 올린 영상의 자막 텍스트를 정책 안에서 읽을 공식 경로가 없습니다. `captions.download`는 그 영상의 자막을 편집할 권한이 있어야 해서 다른 사람 영상에는 403을 돌려줍니다. IFrame Player API는 자막을 켜고 끌 수는 있어도 텍스트를 넘겨주지 않습니다. 공개 문서에 없는 API를 쓰는 것과 스크래핑한 데이터를 얻는 것은 YouTube API Services Developer Policies(III.D.7, III.E.6)가 금지합니다.

아무 공개 영상이나 받아 적을 수 있는 공식 경로는 Gemini API의 유튜브 URL 입력뿐입니다. 하지만 그 결과는 실제 자막이 아니라 AI 전사라서, 사용자가 제대로 들어도 AI가 잘못 적은 곳 때문에 오답 처리될 수 있습니다. AI 공급자, API 키, 비용도 함께 들어옵니다. 그래서 정확한 정답 문장과 작은 첫 구현을 우선해, 미리 준비한 자막 파일을 원본으로 삼았습니다.

## Reconsider when

- 유튜브가 다른 사람의 공개 영상 자막을 읽는 공식 API를 내놓을 때
- 미리 준비한 영상 말고 사용자가 고른 영상으로도 연습하게 하려 할 때
- 준비한 자막의 이용 조건이 바뀌거나 권한을 확인할 수 없게 될 때

## Still-rejected alternatives

- 자막 스크래핑이나 스크래핑된 자막 사용 — Developer Policies III.D.7, III.E.6 위반입니다. 정책이 바뀌지 않는 한 다시 검토하지 않습니다.
- `captions.download` — 자막 편집 권한이 있는 영상, 즉 사실상 직접 올린 영상에만 됩니다. 연습 영상을 직접 올린 영상으로 한정할 때 다시 봅니다.
- 실행 중 AI 전사(Gemini 유튜브 URL) — AI 전사와 실제 발화의 차이가 채점 오류가 되고, 공급자·키·비용이 생깁니다. 사용자가 고른 영상을 지원하려 할 때 다시 봅니다.

## Evidence worth preserving

- `captions.download`는 자막 편집 권한을 요구합니다: https://developers.google.com/youtube/v3/docs/captions/download
- 공개 문서에 없는 API와 스크래핑 금지: https://developers.google.com/youtube/terms/developer-policies (III.D.7, III.E.6)
- 시청자 자막 기여(커뮤니티 기여) 기능은 2020-09-28에 종료되었습니다.
- Gemini API는 공개 유튜브 영상 URL을 입력으로 받습니다(미리 보기 기능, 무료 등급 하루 8시간): https://ai.google.dev/gemini-api/docs/video-understanding
