# 14: `ott-setup`과 코어 갱신

**What to build:** `ott-setup` 스킬. Node 20 이상 검사(없으면 파일을 하나도 안 만들고 멈춤), 고정 코드 설치와 `MANIFEST`, 헤드리스 브라우저 유무 알림, `obj/` 안내와 OBJ 위치·여러 개·밖 경로 처리, 기존 폴더 충돌 처리, 물체ID 제안, `AGENTS.md`/`CLAUDE.md` 블록과 기록 문서, 프로젝트 `.gitignore`(권장: `core.bak/`만 제외), OBJ가 바뀐 뒤 다시 실행할 때의 경고, 스킬 갱신 시 해시 비교 → 목록 → 확인 → `core/` 교체와 `core.bak/` 한 칸 → `check` 한 번. 스킬 폴더 구성(`SKILL.md` + 고정 코드)과 이 저장소 안 구조를 정하고 `ott-setup`을 첫 스킬로 올린다. 스펙 사용자 스토리 1~14. `setup-matt-pocock-skills`의 흐름을 본뜨되 의존하지 않는다.

**Blocked by:** 01 파서와 설정 검사 뼈대, 08 `review` 값·형상 검사

**설계 기록:** [스킬 구성과 단계 연결](../../obj-to-threejs-skills/issues/04-skill-structure.md), [프로젝트 폴더 규약](../../obj-to-threejs-skills/issues/05-project-layout.md), [설정 JSON과 고정 코드의 버전 관리](../../obj-to-threejs-skills/issues/25-versioning.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** resolved

- [x] 빈 폴더에서 `ott-setup`을 따르면 `obj/`, `core/`(+`MANIFEST`), 기록 문서, `AGENTS.md` 블록이 생기고 `check`가 돈다.
- [x] Node가 없거나 버전이 낮으면 아무 파일도 만들지 않고 설치 안내와 함께 멈춘다.
- [x] 이미 있고 이 스킬이 만든 것이 아닌 `core/`·`lib/`·`config.json`은 덮어쓰지 않고 안내한다.
- [x] `core/` 해시가 다르면 바뀐 파일 목록을 보여 주고 확인 뒤에만 교체하며 `core.bak/`는 한 칸만 유지한다. `config.json`·`ext/`·`screen/`·`obj/`는 건드리지 않는다.
- [x] OBJ가 바뀐 프로젝트에서 다시 실행하면 지워질 것을 경고하고 거절하면 아무것도 안 바뀐다.
- [x] 스킬은 `name`·`description`만 필수인 표준 `SKILL.md`이고 모델 호출 금지 표시가 있다(Claude Code는 플래그, 그 밖은 `description`).
- [x] Windows에서 복사로 설치되고 `.claude/skills/`·`.agents/skills/` 양쪽 위치를 안내한다.

## 구현 메모

- 저장소 구조: `skills/<스킬 이름>/`(표준 `SKILL.md` + `scripts/`). `skills/ott-setup/scripts/core/`는 `core/`의 사본이고 `npm run skill`(`build/skill.mjs`)로 다시 만든다. 시험이 두 곳이 같은지 본다. 설치 안내는 `skills/README.md`.
- 질문·확인은 `SKILL.md`(탐색 → 발견 보고 → 한 번에 한 질문 → 초안 확인 → 쓰기), 결정적인 일은 `scripts/setup.mjs`의 `inspect`·`install`·`update`. 동의가 필요한 일(`--reset`, `update --yes`)은 표시 없이 돌리면 경고만 하고 종료 상태 3.
- `setup.mjs`는 단순 문법으로 Node 버전만 먼저 보고, 그 뒤에 `setup-work.mjs`를 불러온다(옛 Node에서도 안내 문장이 나오게).
- "이 스킬이 만든 프로젝트"의 표시는 `core/MANIFEST`. 없이 `core/`·`lib/`·`config.json` 중 하나라도 있으면 어느 명령도 쓰지 않는다.
- 셋업은 `config.json`을 `item`·`model.obj`·`model.hash`·`parts: {}`로 시작한다. 그래서 첫 `check`는 빠진 파츠를 `[오류]`로 알린다(`ott-plan`이 채움).
- OBJ가 바뀌었는지는 내용 해시로만 본다. 같은 OBJ를 옮긴 것은 `model.obj` 경로만 고친다. 바뀌었으면 `--reset`으로 `config.json`·`spec.md`·`lib/`를 지운다(`ext/`·`screen/`·`cases/`·`obj/`는 남김).
- `core/` 교체는 `core.new/`에 다 만든 뒤 자리를 바꾼다(도중 실패해도 `core/`가 비지 않음).
- `AGENTS.md` 블록은 나란히 설치된 `ott-*` 스킬만 적는다(설치 위치 기준 경로). `CLAUDE.md`가 없으면 `@AGENTS.md`로 만들고, 있는데 가져오지 않으면 같은 블록을 넣는다.

## 남긴 것

- 스킬을 저장소 밖(사용자 홈 등)에 설치하면 `AGENTS.md` 블록의 경로가 절대 경로가 된다.
- Claude Code의 `.agents/skills/` 지원과 `skills-ref validate`는 여전히 미확인이다.
- 옛 Node에서 실제로 돌려 본 시험은 없다(판정 함수 `nodeProblem`만 시험).

## 구현 메모

- 저장소 안 구조: 스킬은 `skills/<이름>/`(`SKILL.md` + `scripts/`). `ott-setup`의 고정 코드는 `skills/ott-setup/scripts/core/`에 저장소 `core/`의 사본으로 커밋한다(`npm run skill`로 복사, 시험이 같은지 본다). 설치 안내는 `skills/README.md`.
- 결정적인 일은 `scripts/setup.mjs`(`inspect`·`install`·`update`)가 하고, 질문·확인은 `SKILL.md`를 따르는 AI가 한다. `setup.mjs`는 Node 버전을 본 뒤에야 `setup-work.mjs`를 불러온다. 종료 상태 3은 "사용자 동의가 필요해 아무것도 안 씀"이다. 시험은 `tests/setup.test.mjs`.
- "이 스킬이 만든 프로젝트"는 `core/MANIFEST`가 있는 것으로 본다. 없이 `core/`·`lib/`·`config.json` 중 하나라도 있으면 어느 명령도 쓰지 않는다.
- 셋업은 `config.json`을 `item`·`model`(`obj`, `hash`)·빈 `parts`로 시작한다. 그래서 첫 `check`는 파츠가 빠졌다는 오류를 낸다(`ott-plan`이 채움).
- OBJ가 바뀌었는지는 내용 해시로만 본다. 같은 OBJ를 옮기거나 `obj/`로 복사한 것은 경로만 고친다. 바뀌었거나 `config.json`을 읽을 수 없으면 `--reset`이 있어야 `config.json`·`spec.md`·`lib/`를 지운다(`ext/`·`screen/`·`cases/`·`obj/`는 남김).
- `core/` 교체는 새 사본을 `core.new/`에 다 만든 뒤 자리를 바꾼다(도중 실패해도 `core/`가 비지 않음). `--copy`는 `mtllib`가 가리키는 MTL도 함께 복사한다.
- `AGENTS.md` 블록은 나란히 설치된 `ott-*` 스킬만 적는다(다른 스킬을 설치한 뒤 다시 셋업하면 늘어남). `CLAUDE.md`가 없으면 `@AGENTS.md` 한 줄로 만들고, 있고 `@AGENTS.md`가 없으면 같은 블록을 넣는다.

## 남긴 것

- 스킬 폴더가 프로젝트 밖(예: 사용자 홈)에 있으면 블록에 절대 경로가 적힌다.
- `.agents/skills/`를 Claude Code가 읽는지, `skills-ref validate` 통과 여부는 확인하지 않았다.
