# 20: `ott-embed` 마법사와 `ott-ask`

**What to build:** `ott-embed` 스킬과 `node core/ott.mjs embed` Node 마법사(사람 몫 4단계: 올린 주소, 받는 쪽 `origin`, 테마, 붙인 결과 눈 확인, 단계마다 확인 관문). 앞 단계 확인 표시가 없으면 `ott-review`를 안내하고 멈춘다. 위치는 후보 하나를 근거와 함께 확인, 로컬 HTML이고 위치를 확인했을 때만 직접 수정(최초 `.bak`, `ott-embed:start/end` 주석 사이만 교체), 그 밖은 코드 조각과 위치 설명만. 써 주는 코드는 `origin=`을 채운 iframe 코드와 받는 예시 스크립트(재검증 주석 필수)까지. `~/.ott/`의 `defaults.json`에 테마·강조색·`sites`(최근 5개, 같은 `origin` 합침)를 저장하되 `origin`은 조용히 채우지 않는다. 그리고 `ott-ask`(흐름 지도, 현재 단계, 다음 스킬, 셋업 전이면 `ott-setup` 권유, 미정이 있으면 `ott-attr-edit` 추천). 스펙 사용자 스토리 15~17, 93~96. ADR-0003.

**Blocked by:** 12 통로와 시작값, 14 `ott-setup`과 코어 갱신

**설계 기록:** [붙이기 안내 wizard](../../obj-to-threejs-skills/issues/14-embed-wizard.md), [내보내기 통로 형식](../../obj-to-threejs-skills/issues/10-export-channel.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** ready-for-human

- [x] 마법사가 4단계만 사람에게 묻고 각 단계 확인 뒤에만 다음으로 간다.
- [x] 다시 실행하면 표시 주석 사이만 교체되고 표시가 없으면 새로 붙인다. URL만 있으면 파일을 고치지 않는다.
- [x] 저장된 `origin`이 붙일 HTML의 주소와 다르면 경고한다.
- [x] 전역 파일이 없거나 깨져도 빈 기본값으로 진행한다.
- [x] `ott-ask`가 상태(셋업 전, 미정 있음, 구현 전 등)에 따라 다음 스킬을 정확히 알려 준다. 진행 파일은 따로 두지 않는다.
- [x] `AGENTS.md`의 스킬 목록(이름·설명·경로)이 모든 스킬을 가리킨다.

## 구현 메모

- 리뷰 통과 표시가 없어서 새로 만들었다: `ott-review finish`가 모두 통과해 닫을 때 `lib/ott-build.json`에 `review: { config: config.json 해시 }`를 적고(`core/lib.mjs`의 `markReviewed`), `start`가 지운다. `lib/`를 다시 만들면 사라진다. `ott-build`만 끝낸 상태(작업 목록은 모두 체크)와 리뷰 통과를 가르기 위해서다.
- `core/embed.mjs` + `node core/ott.mjs embed [--check] [--html <파일|주소>] [--line <줄>] [--values <JSON>] [--finish <id>] [--title <글>]`. 위치는 AI가 찾아 확인받고 `--line`(그 줄 앞)으로 넘긴다. 로컬 `.html`이고 `--line`이나 표시 주석이 있을 때만 고친다. 붙일 페이지의 주소는 `--html`이 주소면 그것, 로컬 파일이면 canonical·`og:url`에서 읽어 `origin`과 견준다(모르면 견주지 못했다고 알림). `--check`는 묻지 않고 시작 검사와 붙일 곳만 알린다(AI용).
- 마법사는 사람이 자기 터미널에서 돌린다(대화형). 입력이 끝나면(EOF) 아무것도 저장하지 않고 멈춘다. 파일은 3단계 확인 뒤에 쓰고, 전역 기본값은 4단계 확인 뒤에만 쓴다.
- `skills/ott-ask/scripts/ask.mjs`는 `core/` 없이도 돈다(셋업 전 판정). 그 뒤 판정은 프로젝트 `core/`의 `spec.mjs`·`lib.mjs`를 쓴다. 아무것도 쓰지 않는다.
- `AGENTS.md` 스킬 목록은 `ott-setup`이 나란히 설치된 `ott-*` 스킬을 읽어 쓰므로 새 스킬 두 개가 자동으로 들어간다(시험: `tests/ask.test.mjs`).
- `npm run skill`이 `docs/channel.md`를 `ott-embed/references/`에도 복사한다.
- 시험: `tests/embed.test.mjs`, `tests/ask.test.mjs`. 사람이 직접 돌리는 대화형 터미널 동작(Claude Code `!`에서 입력이 되는지 등)은 확인하지 않았다.
