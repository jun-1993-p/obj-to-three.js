# 17: `ott-attr-edit` 페이지

**What to build:** `ott-attr-edit` 스킬과 `attr-edit.html` 굽기. `config.json`과 `lib/model.js`를 한 HTML로 구워 더블클릭으로 열린다(서버·인터넷 불필요). B안 배치(위 3D 파츠 클릭 강조, 아래 서랍: 미정 카드 먼저, 전체 항목은 접어 둠). 미정은 주황, 사람이 정한 값은 초록 "내가 정함". 슬라이더 범위·간격 수정과 추가·삭제, 내부값은 글로 요청. "결과 복사" JSON은 바꾼 것만(`changes:[{path, op, value, answer?}]`, `base`는 구울 때 `config.json` 해시)이고 채팅에 붙여 넣으면 AI가 검사해 반영한다. 스펙 사용자 스토리 39~44. `format` 필드는 쓰지 않는다(스펙 열린 결정).

**Blocked by:** 09 three.js 번들과 뷰어 뼈대, 07 `spec` 명령

**설계 기록:** [수정 페이지의 모양과 결과 형식](../../obj-to-threejs-skills/issues/18-attr-edit-page.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** resolved

- [x] 구운 HTML이 `file://`에서 열려 3D와 미정 카드가 보인다(헤드리스 확인, 없으면 건너뜀).
- [x] 결과 복사 JSON을 반영하면 답한 미정 경로만 `marks`에서 `open` → `user`로 바뀐다.
- [x] `base` 해시가 현재 `config.json`과 다르면 AI가 알린다.
- [x] 고친 뒤 `ott-spec`을, 구현한 뒤라면 `ott-build`를 다시 부르라는 안내가 나가고 자동 실행은 없다.
- [x] 내부값(구간 좌표)은 직접 못 고치고 `request`로만 남는다.

## 구현 메모

- 새 스킬 `skills/ott-attr-edit/`: `SKILL.md`, `scripts/attr-edit.mjs`(명령 `bake`·`apply`), `assets/attr-edit.html`(페이지 틀). 고정 코드는 프로젝트의 `core/`를 불러 쓴다(`ott-plan`과 같음).
- `bake`: `config.json`, 모델, `core/three.min.js`를 `attr-edit.html` 한 파일에 넣는다(`<script src>` 없음). 모델은 `core/lib.mjs`의 `modelScript`로 만든 `lib/model.js`와 같은 classic 스크립트(`window.OTT_MODEL`)다. `lib/`를 읽지 않고 OBJ에서 만드는 것은 `ott-plan` 직후(`ott-build` 전)에도 쓰기 때문이다. OBJ 해시가 `model.hash`와 다르면 굽지 않는다. 미정 카드의 강조 파츠·치수선은 `ott-plan` 카드와 같은 셈이고, `group` 묶음은 파츠마다 따로 보인다.
- 페이지(B안): 위 three.js 3D(OrbitControls 회전·확대, 누르면 파츠 강조, 미정 파츠는 주황 모서리), 아래 서랍에 미정 카드, "전체 항목 펼치기"(`<details>`)에 파츠(역할 이름·단위) → 슬라이더(이름·최소·최대·간격, 삭제, 추가 양식) → 구현 명세(내부값, 입력칸 없이 글로 요청) → 확인할 동작(`behaviors`, 읽기 전용) → 자유 입력. 미정 주황 `#d9822b`, 사람이 정함 초록 `#2f8f4e`. 대화 상자(`prompt`)는 쓰지 않는다.
- 결과 복사: `{ ott: 'attr-edit', item, base, changes: [{ path, op, value?, answer? }] }`. `format`은 없다. `op` 이름은 `set`·`confirm`·`add`·`remove`·`request`로 확정. 자유 입력의 `path`는 `/`, 내부값 요청은 그 항목의 경로다. 원래 값으로 되돌린 칸과 지운 슬라이더 아래의 바꾼 것은 결과에서 빠진다.
- `apply` 규칙: 하나라도 틀리면 아무것도 쓰지 않는다. `set`은 사람이 고칠 수 있는 항목(`/parts/*/role`, `/model/unit`, `/sliders/*/label|min|max|step`)이나, 미정 항목에 AI가 낸 후보 값만 된다. 나머지는 `[오류] … request(글로 요청)로 적으세요.` `set`·`confirm`·`add`로 바뀐 경로는 `marks`에 `user`로 남는다(미정이 아니던 값도: `ott-plan`을 다시 불러도 지켜지게). `add`는 이름·범위·간격만 쓰고 `/sliders/<id>`를 미정으로 두며 재는 곳·늘이는 곳은 AI가 정한다(그때까지 `check` 오류). `remove`는 그 아래 `marks`도 지운다. `request`는 바꾸지 않고 목록으로 알린다. `base`가 다르면 `[알림] /:`을 내고 반영한다(`ott-plan answer`와 같음). 끝에 `check`와 "다음 단계: ott-spec을 다시 부르세요"(`lib/ott-build.json`이 있으면 이어서 `ott-build`)를 낸다. 실행은 하지 않는다.
- `apply`는 바뀐 것을 차례로 메모리의 설정에 반영하며 검사한다(지운 슬라이더를 고치거나 같은 id를 두 번 더하면 `[오류]`).
- 페이지: 카드마다 `editable`(스크립트의 `editable()`과 같은 판정)을 받아, 내부값 미정의 직접 입력은 `request`로 보낸다. 글로 요청한 카드는 "요청함"(아직 미정), 값 없는 단위에는 "그대로 둬"가 없다. 한 카드의 답은 하나만 남고, 입력하던 글은 다시 그려도 남는다.
- 요청을 옮기는 것은 AI가 `config.json`을 직접 고치는 방식이다(`user` 경로는 건드리지 않음). 미정에 대한 요청이면 옮긴 뒤 `confirm`(answer = 요청 원문)으로 닫는다.
- 시험은 `tests/attr-edit.test.mjs`(스크립트 명령, 헤드리스 브라우저가 있으면 스크린샷으로 3D와 프로브로 카드·조작·결과 복사 → `apply`).
- `GLOSSARY.md`에 "수정 페이지"를 더했다.

## 남긴 것

- AI 층(요청을 설정으로 옮기는 흐름)은 돌리지 않았다. 사람이 돌릴 몫이다.
- `set`·`add`는 최소 < 최대, 간격 > 0을 보지 않는다(`check`가 원본 범위만 본다).
- `plan.mjs`와 겹치는 코드(JSON 포인터, `focusOf`, `questionOf`)는 스킬끼리 불러 쓸 수 없어 복사했다. 셋째 스킬이 같은 것을 쓰면 `core/`로 옮긴다.
- `ott-ask`가 미정이 남으면 `ott-attr-edit`을 추천하는 것(스토리 17)은 20번 몫이다.
