# 25: 화면 상수 파일(screen/consts.js)

**What to build:** 화면 코드에 박히던 리터럴(버튼 선택지 값·개수, 시작값, 색 등)을 `ott-build`가 처음부터 `screen/consts.js`로 떼어 두게 한다. 화면 연결 약속(`docs/screen.md`)과 `ott-build`가 이를 명시한다. `ott-edit`(26)이 코드를 건드리지 않고 리터럴만 고치기 위한 바탕이다.

**Blocked by:** 없음

**Status:** wontfix

## 약속

- 파일 내용은 `SCREEN_CONSTS = { ... };` 한 문장이고 중괄호 안은 JSON(리터럴만)이다. 화면이 `file://`에서도 열려야 해서 JSON 파일을 불러오지 않는다.
- `screen/index.html`이 `screen.js`보다 먼저 이 파일을 읽고, `screen.js`는 읽기만 한다.
- `config.json`에 이미 있는 값(바깥 범위·간격·마감)은 두지 않는다(같은 값이 두 곳에 있으면 어긋난다).
- 슬라이더 id를 키로 한 숫자 목록은 그 슬라이더의 선택지로 본다(바깥 범위 안이어야 한다).

## 할 일

- [x] `docs/screen.md`에 약속(`npm run skill`로 스킬 `references/`에 복사).
- [x] `ott-build` SKILL: 화면 리터럴은 `screen/consts.js`에 둔다.
- [x] 기본 레이아웃(`core/screen-default/`)에 빈 `consts.js`와 읽는 자리.
- [x] 화면 정적 검사가 파일 모양(한 문장, JSON)을 본다.

## 구현 메모

- 해석·쓰기·검사는 `core/screen-consts.mjs`(`parseScreenConsts`, `formatScreenConsts`, `constsChoiceProblems`, `screenConstsProblems`). `ott-edit`도 이것을 쓴다.
- 모양이 틀리거나 선택지가 바깥 범위(생략하면 원본 치수) 밖이면 `[오류]`다. 다른 정적 검사(알림)와 달리 글자 추측이 아니라 정해진 약속이라 막는다. `review`와 `build`(조립 전, `lib/`를 만들지 않음) 둘 다 본다. 파일이 없으면 보지 않는다.
- 결과 문장의 path는 `screen/consts.js`, 선택지 문제는 `screen/consts.js#/<키>`.
- 기본 레이아웃: `core/screen-default/consts.js`(`SCREEN_CONSTS = {};`)와 `index.html`의 `<script src="consts.js">`(화면 스크립트 앞).
- 시험: `tests/screen-consts.test.mjs`.

## 없앰(2026-12-09)

`ott-edit`을 없애면서(26) 화면 리터럴을 따로 떼어 둘 까닭이 사라졌다. 화면 값은 `screen.js`에 그대로 두고, 바꾸려면 `ott-plan`의 `layout.changes` → `ott-spec` → `ott-build`로 간다. `core/screen-consts.mjs`, 기본 레이아웃의 `consts.js`와 읽는 자리, `docs/screen.md`의 "화면 상수" 절, build·review의 검사, 시험을 모두 지웠다(main에 합치기 전이라 약속 번호는 그대로).
