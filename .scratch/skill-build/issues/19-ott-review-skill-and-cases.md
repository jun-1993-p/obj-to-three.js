# 19: `ott-review` 스킬과 사례 기록

**What to build:** `ott-review` 스킬. `review` 명령(08, 13)을 돌리고 결과(고친 것·못 고친 것·확인 못 한 것)를 대화로만 보고한다. 고치는 곳은 `ext/`·`screen/`뿐이고(`core/`는 원본으로 복원), `spec.md` 자체의 문제는 `(어긋남: 이유)` 표시 후 `ott-plan`으로 보내며, 최대 3번 돈다. `code-review`의 Spec 축이 있으면 `ext/`·`screen/`을 `spec.md`와 대조하고 없으면 직접 읽는다(필수 의존 아님). 실패 항목은 체크를 풀고 `(리뷰 실패: 이유)`를 붙인다. 통과 뒤 확장 변형이 있었을 때만 사례(`case.md` 다섯 항목 + `transform.js` + 색인 한 줄)를 프로젝트 `cases/`와 `~/.ott/cases/`에 자동으로 남긴다. 스펙 사용자 스토리 69, 70, 77~80.

**Blocked by:** 08 `review` 값·형상 검사, 13 `review` 화면 검사, 18 `ott-spec`과 `ott-build` 스킬

**설계 기록:** [코드 리뷰 단계의 검사 항목](../../obj-to-threejs-skills/issues/13-review-checks.md), [사례 자료 활용 방식](../../obj-to-threejs-skills/issues/15-case-usage.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** ready-for-agent

- [ ] 일부러 어긋나게 만든 `ext/`·`screen/`이 최대 3번 안에 고쳐지거나 남은 항목이 사용자에게 보고된다.
- [ ] `config.json`·`spec.md`·`lib/model.js`는 이 스킬이 고치지 않는다.
- [ ] 통과하지 못한 확장은 사례로 남지 않는다. 확장이 없으면 아무것도 쓰지 않는다.
- [ ] 사례는 스킬 폴더에 쓰이지 않아 스킬을 갱신해도 지워지지 않는다.
- [ ] 브라우저가 없을 때 화면 항목이 `(확인 못 함: 브라우저 없음)`으로 표시되고 대화로도 알려진다.
