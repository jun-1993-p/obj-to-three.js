# `ott-build`가 남기던 기록의 자리

Type: grilling
Status: resolved

## Question

[코드 리뷰 단계의 검사 항목](13-review-checks.md)에서 `review.md`를 없애기로 했다. 그 파일에 적기로 했던 기록이 갈 곳을 정한다.

- `ott-build`가 멈춘 원인 ([구현 명세 체크리스트 형식](12-spec-checklist.md))
- 시작할 때 `spec.md`의 JSON 블록으로 `config.json`을 덮어쓰며 잃는 이전 값
- `ott-build`가 구간·내장 변형 기준점·확장 변형을 고친 내용
- `spec.md`와 `config.json`이 어긋난 항목 ([슬라이더 구성 단계의 방식](08-slider-setup.md))
- `spec.md` 작업 목록의 `(리뷰 실패: review.md 참고)` 표시
- 화면 확인을 못 했다는 사실 ([고정 스크립트의 실행 환경](21-script-runtime.md))

후보: 대화 보고만 / `spec.md` 안의 한 구역 / `config.json`의 `marks`. 영향받는 티켓(04·05·07·08·12·21)의 `review.md`·`리뷰.md` 언급을 함께 고친다.

## Answer

- 새 기록 파일은 없다. `spec.md`는 하나뿐이고 정의의 기준이다. 이번 실행에서 한 일(덮어쓴 이전 값, `ott-build`가 고친 구간·기준점·확장 변형)은 끝날 때 대화로만 보고한다. 블록과 `config.json`에 함께 반영되므로 이력은 git으로 충분하다.
- 다음 세션에도 알아야 하는 상태는 해당 체크리스트 항목 끝에 `(상태: 이유 한 줄)` 하나로 붙인다. 상태는 `멈춤`·`리뷰 실패`·`확인 못 함`·`어긋남` 네 가지다. 같은 항목이 통과하면 `ott-build`·`ott-review`가 표시를 지운다. 기존 `(리뷰 실패: review.md 참고)`는 `(리뷰 실패: 이유 한 줄)`로 바뀐다. `config.json`의 `marks`는 진행 상태에 쓰지 않는다.
- `ott-review`가 고칠 수 있는 것은 `spec.md`에 적힌 내용 안에서 `ott-build`가 만든 코드(`ext/`·`screen/`)뿐이다. `config.json`·`core/`·`lib/model.js`·`spec.md`는 고치지 않는다.
- `spec.md` 자체가 문제(모순·불가능·명세에 없는 동작)이면 고치지 않고 `(어긋남: 이유)`를 붙인 뒤 `ott-plan`을 다시 부르라고 안내한다. `ott-plan`은 시작할 때 이 표시부터 읽고 묻는다.
- `config.json`이 JSON 블록과 다르면 고치지 않고 `(어긋남: config.json이 블록과 다름)`을 붙인다. `ott-build`를 다시 돌리면 블록으로 덮어쓴다. 블록이 틀렸으면 `ott-plan`으로 보낸다.
- 브라우저가 없어 화면 확인을 못 하면 해당 항목마다 `(확인 못 함: 브라우저 없음)`을 붙이고 대화로도 알린다. 이후 통과하면 지운다.
- 닫힌 티켓 04·05·07·08·12·13·21의 `review.md`·`리뷰.md` 언급은 본문을 두고 정정 주석만 붙였다. 05의 폴더 트리 `리뷰.md` 줄은 지웠다. 13의 "`config.json`도 고침"은 이 결정으로 정정된다.
