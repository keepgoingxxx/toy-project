# 영어 음성 대조

사용 권한이 있는 음성과 최대 10분의 자막을 로컬에서 비교한다. Python 3.12와 FFmpeg가 필요하다. 모델과 패키지를 준비한 후 인터넷을 끄고 실행할 수 있다. 오디오, 모델 및 결과 JSON은 Git에 올리지 않는다.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install numpy==2.5.5 onnxruntime==1.32.0
curl -fL https://huggingface.co/Xenova/wav2vec2-base-960h/resolve/main/onnx/model_quantized.onnx -o ctc.onnx
.venv/bin/python scripts/test_align_english.py
.venv/bin/python scripts/align_english.py lib/practice/data/eIho2S0ZahI.json audio.mp4 ctc.onnx review.json
```

입력 JSON의 sentences 배열에 text, start, end를 넣는다. 시간 단위는 초이며 출력 파일은 새 이름을 쓴다. 모델 파일은 SHA-256으로 확인한다.

## 결과 검토

- 앱 시각은 오디오 시각에 `--offset` 값을 더한 값이다. 같은 편집본이면 기본값 0을 사용한다. 다른 편집본은 앞·중간·끝의 차이를 확인한다.
- Wav2Vec2 CTC 출력에서 대본을 순서대로 찾는다. first와 last는 글자를 감지한 20ms 프레임의 경계다. 실제 발음의 경계와 다를 수 있다. score는 글자별 최대 확률의 평균이다.
- late-start와 early-end는 잘림 의심, gap은 긴 여백을 의미한다. 숫자, 근거 부족, 과도하게 늘어난 단어는 후보에서 제외한다. 처음 150ms, 끝 180ms의 여유를 둔다.
- candidates 배열은 문구 해시와 시작·끝 밀리초를 담는다. 검토한 배열만 lib/practice/data/alignment-index.json의 영상 ID 키에 넣는다. 문구가 중복되거나 보정 범위를 벗어나면 제안하지 않는다. 연습 화면의 미세 조정에서 비교 후 적용을 선택하면 기기에 저장된다. 초기화하면 원래 구간을 복원한다.

## 자료와 편집 차이

- [Julian Treasure](https://www.ted.com/talks/julian_treasure_how_to_speak_so_that_people_want_to_listen)와 [James Veitch](https://www.ted.com/talks/james_veitch_this_is_what_happens_when_you_reply_to_spam_email)는 TED MP4와 앱 대본을 대조했다. TED 대본과 앱의 12초 차이에서 MP4 인트로 약 3.5초를 뺀 `--offset 8.5`를 사용했다. 유튜브 편집본과 차이가 날 수 있어 비교용으로만 사용한다.
- [John Lloyd](https://www.ted.com/talks/john_lloyd_what_you_hear_when_you_stop_talking)는 TED 영어 음성과 대본으로 대조했다. 괄호로 시작하는 효과음 줄을 빼고 각 줄의 끝은 다음 자막 시작으로 두었다. `--combine`으로 최대 네 줄을 묶은 경우도 비교한다. 앱 문장과 자막 번호는 서로 다를 수 있다.
