# 23: ott-attr-edit을 ott-plan으로 흡수

**What to build:** `ott-attr-edit`의 수정 페이지(3D, 미정 카드, 이름·범위 고치기, 슬라이더 추가·삭제, 글 요청)와 반영을 `ott-plan`으로 옮기고 스킬을 없앤다. `ott-plan`의 미정 카드 페이지(`plan-cards.html`, `cards`)는 이 페이지로 대체한다.

**Blocked by:** 22

**Status:** resolved

## 왜

따로 두면 계획을 마친 뒤 `config.json`을 고치는 길이 `ott-plan`의 질문과 완료 관문을 건너뛴다(슬라이더를 더하면 AI가 재는 곳·구간을 새로 추측한다). 같은 일(미정에 답하기)을 하는 페이지·결과 형식·반영 명령도 둘씩 있었다.

## 할 일

- [x] 페이지와 반영 코드를 `skills/ott-plan/`(`assets/`, `scripts/page.mjs`)로 옮긴다. 미정 카드의 첫 후보는 추천으로 표시한다.
- [x] `plan.mjs cards`와 `assets/cards.html`을 지운다. 채팅 답(`answer`)은 그대로 둔다.
- [x] 반영 뒤 다음 단계는 같은 `ott-plan` 흐름(완료 관문)이다.
- [x] `skills/ott-attr-edit/`을 지우고 가리키던 곳(`ott-ask` 흐름 지도, 다른 스킬 본문, `GLOSSARY.md`, `docs/`)을 고친다.
- [x] 시험을 옮긴다(`tests/attr-edit.test.mjs`, `tests/plan.test.mjs`의 카드 시험).

## 구현 메모

- 페이지는 `skills/ott-plan/assets/page.html`, 굽기·반영은 `skills/ott-plan/scripts/page.mjs`(`bake`, `apply`). 프로젝트에 생기는 파일은 `plan-page.html`, 붙여 넣은 결과는 `plan-result.json`이다(임시 파일 `plan-*`).
- 결과 표시는 `ott: "plan-page"`. 레이아웃·사례·계획 기록(`/layout`, `/screen`, `/cases`, `/plan`)은 페이지 결과로 고치지 않는다.
- 옛 카드 페이지의 `group` 묶음 카드("따로" 빼내기, 역할 이름 번호 붙이기, 겹치는 이름 막기)와 첫 후보 "추천" 표시를 페이지로 옮겼다. 묶음의 답은 "결과 복사" 때 파츠마다 `set`·`confirm`·`request`로 펼친다.
- `apply`는 끝에 `check`와 부수 효과 표(`plan.mjs effects`)를 찍고 "ott-plan을 이어 가세요(merge·라운드·finish)"로 끝난다. 다른 스킬은 부르지 않는다. 옛 `attr-ai.json`(AI가 요청을 옮긴 뒤 미정 닫기)은 기존 `answer`로 대신한다.
- `plan.mjs answer`는 그대로 뒀다(`base`·`free`도 받는다).
- 시험: `tests/attr-edit.test.mjs` → `tests/plan-page.test.mjs`(묶음 카드·추천 표시 시험 추가), `tests/plan.test.mjs`의 카드 시험은 지웠다.
- `ott-plan`은 화면 파일을 고치지 않으므로(코드는 `ott-build`의 몫) `skills/ott-plan/references/`의 `screen.md`·`channel.md`를 지우고 `build/skill.mjs`의 복사 대상에서 `ott-plan`을 뺐다.
- 같은 이유로 `save-screen`(프로젝트 `screen/`을 전역 `~/.ott/screen/`에 저장)을 `plan.mjs`에서 `skills/ott-build/scripts/build.mjs`로 옮겼다.
- `core/ott.mjs build --preview`는 이제 `screen/`을 만들지 않는다. 프로젝트 `screen/`이 있으면 그것, 없으면 기본 레이아웃(전역 → 스킬 기본값)을 복사하지 않고 그대로 조립한다. 16번에서 정한 "preview가 기본 레이아웃을 `screen/`에 복사한다"를 바꾼 것이다. 기본 레이아웃을 `screen/`에 까는 일은 `lib/`를 만들 때(`ott-build`)만 한다.
