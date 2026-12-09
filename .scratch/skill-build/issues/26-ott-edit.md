# 26: ott-edit 스킬 — 리터럴만 고치기

**What to build:** `ott-build` 뒤에 코드를 건드리지 않고 리터럴만 고치는 스킬. 범용 AI가 지금 리터럴 값을 읽어 사람에게 보이고, 사람이 말한 대로 바꾼다(HTML 페이지 없음). 대상은 `config.json`의 슬라이더 이름·바깥 범위·간격, 마감 이름·색, 그리고 `screen/consts.js`(25)의 값이다. 구조(슬라이더 추가·삭제, 재는 곳, 구간, 파츠, 조작 방식)는 `ott-plan`으로 보낸다.

**Blocked by:** 22, 25

**Status:** wontfix

## 결정(2026-12-08 대화)

- Q10 코드 수정 없음. 리터럴만.
- Q11 `config.json`과 `screen/consts.js`를 한 번에 고친다.
- Q12 페이지 없이: 스크립트가 지금 값을 목록으로 내고, AI가 바꿀 것을 파일로 넘긴다.
- Q14 반영할 때 결정적 검사: `check` 통과, 선택지 값이 바깥 범위 안.
- Q15 반영 스크립트가 `spec.md` 갱신(작업 목록 체크 유지) → `lib/` 다시 만들기 → `node core/ott.mjs review`. 통과했고 고치기 전에 리뷰 통과 표시가 있었으면 표시를 다시 남긴다. 실패하면 모두 되돌린다. 스크린샷은 사람에게 보여 확인받는다.

## 할 일

- [x] `skills/ott-edit/scripts/edit.mjs`: `show`(경로 = 값 목록), `set <바꿀 것.json>`(경로·값 검사 → 반영 → 위 흐름 → 실패면 되돌림).
- [x] 고칠 수 있는 파일은 `config.json`과 `screen/consts.js` 둘뿐이다(2026-12-08 사용자 결정. 코드 생성·수정·삭제는 `ott-build`만).
- [x] 바뀐 `config.json` 경로는 `marks`에 사람의 답으로 남긴다: `{ user: { q, a, by: "ott-edit" } }`(원본보다 얇은 두께 하한 포함). `ott-plan`을 다시 불러도 `merge`가 사람이 정한 경로를 옛 값으로 되돌리므로 덮어쓰지 않고, 보고에서 ott-edit으로 고친 값을 지켰다고 따로 알린다. `ott-plan`은 `screen/consts.js`를 건드리지 않는다.
- [x] 22의 완료 표시가 이 리터럴에 흔들리지 않는다.
- [x] `SKILL.md`, `ott-ask` 흐름 표, `skills/README.md`.
- [x] 시험: 리터럴 고치기 → 리뷰 표시 유지, 범위 밖 선택지 → 거절·되돌림, 구조 경로 → 거절.

## 구현 메모

- `skills/ott-edit/SKILL.md`, `skills/ott-edit/scripts/edit.mjs`(`show`, `set`). 고칠 것 파일은 `{ "changes": [{ "path", "value", "a" }] }`이고, 화면 상수 경로는 `screen/consts.js#/<JSON 경로>`.
- 시작 조건: `spec.md`와 `lib/ott-build.json`이 있고, 열린 리뷰(`.ott-review.json`)가 없고, `config.json`이 명세의 설정 블록과 같아야 한다.
- 화면 상수는 있는 값만, 같은 종류로만 고친다(객체는 키로 내려가 적는다). 새 키는 화면 코드가 바뀌어야 하므로 거절한다.
- `spec.md`는 다시 만들고 작업 목록 항목 수가 같으면 자리대로 체크·상태를 옮긴다(리터럴만 바뀌면 항목 글이 달라질 수 있어서). 다르면 글이 같은 항목만(`carryWorkMarks`).
- 실패하면 `config.json`·`screen/consts.js`·`spec.md`·`lib/`를 통째로 되돌린다(`lib/`는 임시 폴더에 떠 둔다).
- `ott-ask` 흐름 지도에 곁가지 `(ott-edit)`로 넣었다(`ott-review` 뒤, 지금 단계가 되지 않는다).
- 시험: `tests/edit-skill.test.mjs`.

## 결정 바뀜(2026-12-09 코드 리뷰 뒤)

- Q11을 바꾼다: `ott-edit`은 `screen/consts.js`만 고친다. 슬라이더 이름·바깥 범위·간격, 마감 이름·색은 `ott-plan`의 몫이다. `marks`의 `by: "ott-edit"`과 `merge`의 따로 알림은 지웠다.
- Q14·Q15를 바꾼다: 맞는지 판정은 `ott-review`의 몫이다. `ott-edit`은 경로·값 모양만 검사하고 쓴 뒤, 리뷰 통과 표시를 지우고(통과 표시는 `config.json` 해시만 봐서, 지우지 않으면 리뷰 없이 `ott-embed`로 넘어간다) "다음 단계: 자동 — ott-review"로 끝난다. `spec.md`·`lib/` 다시 만들기, 빌드·리뷰 돌리기, 되돌리기는 하지 않는다(`lib/`는 `ott-review`의 `run`이 다시 조립한다).
- 코드를 고치는 스킬(`ott-build`, `ott-edit`)은 끝에 `ott-review`로 자동으로 이어 간다.
- 화면 상수의 값은 `screen/consts.js` 한 곳에만 있다(`config.json`에 옮겨 적지 않는다). `ott-plan`은 읽기만 하고, `ott-build`·`ott-review`는 이미 있는 값을 명세가 바꾸라고 하지 않으면 그대로 둔다(`docs/screen.md`).

## 없앰(2026-12-09)

`ott-edit`은 고칠 수 있는 범위가 좁아(바깥 범위처럼 실제로 자주 바꾸는 값은 구간과 함께 봐야 해서 어차피 `ott-plan`으로 간다) 원하는 결과를 내기에 제약이 너무 많았다. 스킬을 없애고 값 수정도 모두 `ott-plan` → `ott-spec` → `ott-build`(→ `ott-review` 자동)로 한다. 이어 부르기는 지금처럼 사람이 한다. `skills/ott-edit/`, 시험, `ott-ask` 흐름 지도의 곁가지를 지웠다.
