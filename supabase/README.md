# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## 공유 영상 보호와 복습 조회 변경

1. 운영 DB가 `20261217180000_store_merged_sentence_count.sql`까지 적용됐는지 확인한다. 데이터가 있는 운영 DB에서 과거의 테이블 재생성 마이그레이션을 다시 실행하지 않는다.
2. 홈에서 공개 컬럼을 명시하는 앱을 먼저 배포한다. 이전 앱의 `select *`는 등록자 조회 권한을 제거한 뒤 실패할 수 있다.
3. `20261217210000_preserve_shared_videos.sql`과 `20261217211000_review_sentences.sql`을 순서대로 적용한다. 새 복습 함수가 없는 동안 앱은 기존 방식으로 조회한다.
4. 비로그인 홈과 영상 상세, 로그인 후 단어장·틀린 문장 페이지 이동, 새 자막 구간 저장을 확인한다. 앱을 되돌릴 때도 공개 컬럼 목록은 유지한다.

로컬 테스트 DB에서만 `supabase/tests/shared_video_review.sql`을 마이그레이션 소유자로 실행한다. 테스트는 가상 사용자와 영상을 만들고 계정 삭제, 복습 링크, 등록자 조회 권한을 확인한 후 롤백한다.
