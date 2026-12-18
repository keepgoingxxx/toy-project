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

## 관리자 기능

앱 배포 전에 20261218020000_timing_admin.sql을 적용한다. 초기 관리자 목록은 비어 있으며 앱에서 스스로 관리자가 될 수 없다.
운영자가 Supabase Authentication에서 본인 확인한 UUID로 timing_admins.user_id를 등록한다. 기본 권한은 싱크 관리이며 manage_users를 true로 설정한 계정만 사용자 목록과 분석 권한을 관리한다. 권한을 회수하려면 해당 행을 삭제한다.

- /admin/timing에서 기존 영상의 구간을 선택한다. 저장값 조회는 Gemini 호출 없이 이전에 적용한 시간과 원본을 비교하고 복원한다.
- 구간 재분석은 새 전사와 기존 문장 기준의 독립 검증을 수행한다. 숫자는 현재 자막과의 차이다. 발화 정확도는 각 재생 버튼으로 확인한다. 승인한 시각만 모든 사용자의 다음 연습에 반영된다.
- /admin/users의 분석 중지는 새 등록과 추가 구간 요청을 제한한다. 이미 시작된 작업, 로그인, 기존 학습 기록에는 영향을 주지 않는다.
