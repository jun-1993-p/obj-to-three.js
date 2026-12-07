# 19: `ott-review` 스킬과 사례 기록

**What to build:** `ott-review` 스킬. `review` 명령(08, 13)을 돌리고 결과(고친 것·못 고친 것·확인 못 한 것)를 대화로만 보고한다. 고치는 곳은 `ext/`·`screen/`뿐이고(`core/`는 원본으로 복원), `spec.md` 자체의 문제는 `(어긋남: 이유)` 표시 후 `ott-plan`으로 보내며, 최대 3번 돈다. `code-review`의 Spec 축이 있으면 `ext/`·`screen/`을 `spec.md`와 대조하고 없으면 직접 읽는다(필수 의존 아님). 실패 항목은 체크를 풀고 `(리뷰 실패: 이유)`를 붙인다. 통과 뒤 확장 변형이 있었을 때만 사례(`case.md` 다섯 항목 + `transform.js` + 색인 한 줄)를 프로젝트 `cases/`와 `~/.ott/cases/`에 자동으로 남긴다. 스펙 사용자 스토리 69, 70, 77~80.

**Blocked by:** 08 `review` 값·형상 검사, 13 `review` 화면 검사, 18 `ott-spec`과 `ott-build` 스킬

**설계 기록:** [코드 리뷰 단계의 검사 항목](../../obj-to-threejs-skills/issues/13-review-checks.md), [사례 자료 활용 방식](../../obj-to-threejs-skills/issues/15-case-usage.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** ready-for-human

- [ ] 일부러 어긋나게 만든 `ext/`·`screen/`이 최대 3번 안에 고쳐지거나 남은 항목이 사용자에게 보고된다. (스크립트 쪽: 실패 → 고침 → 통과, 검사 4번 제한과 남은 항목 출력은 시험함. AI가 고치는 층은 사람이 돌림)
- [x] `config.json`·`spec.md`·`lib/model.js`는 이 스킬이 고치지 않는다.
- [x] 통과하지 못한 확장은 사례로 남지 않는다. 확장이 없으면 아무것도 쓰지 않는다.
- [x] 사례는 스킬 폴더에 쓰이지 않아 스킬을 갱신해도 지워지지 않는다.
- [x] 브라우저가 없을 때 화면 항목이 `(확인 못 함: 브라우저 없음)`으로 표시되고 대화로도 알려진다.

## 구현 메모

- `skills/ott-review/scripts/review.mjs`: `start`(시작 검사, `core/`를 나란히 설치된 `ott-setup`의 원본으로 복원 — 원본 해시가 `MANIFEST`와 같을 때만, `config.json`이 블록과 다르면 걸리는 항목에 `(어긋남: config.json이 블록과 다름)`을 붙이고 멈춤), `run`(lib/가 낡았으면 다시 조립, 항목마다 확인과 화면 검사, 체크·상태 표시를 고쳐 적음, 최대 4번 = 처음 + 고친 뒤 3번), `fail`·`mismatch`(AI 판정), `finish`(통과했고 확장 변형이 있을 때만 사례를 프로젝트 `cases/`와 `~/.ott/cases/`에 씀).
- 리뷰를 여는 순간 `config.json`·`spec.md`(체크·상태 표시를 뺀 글)·`lib/model.js`의 지문을 `.ott-review.json`(임시, `finish`가 지움)에 적고, 바뀌면 `run`·`finish`가 거절한다.
- 항목 확인을 `ott-build`의 `build.mjs`에서 `core/work.mjs`(`verifyWorkItem`)로 옮겨 두 스킬이 같은 판정을 쓴다. `ott-build`는 이 함수가 없는 옛 `core/`면 갱신을 안내한다.
- 사례 이름이 같고 변형이 같으면 덮어쓰고(색인 줄 하나), 변형이 다르면 거절한다(다른 상품의 사례를 덮지 않음).
- `npm run skill`이 화면 약속 문서를 `ott-review/references/`에도 복사한다.
- 시험: `tests/review-skill.test.mjs`(브라우저는 `OTT_BROWSER`로 일부러 없앰).
