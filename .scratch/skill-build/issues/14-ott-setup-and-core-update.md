# 14: `ott-setup`과 코어 갱신

**What to build:** `ott-setup` 스킬. Node 20 이상 검사(없으면 파일을 하나도 안 만들고 멈춤), 고정 코드 설치와 `MANIFEST`, 헤드리스 브라우저 유무 알림, `obj/` 안내와 OBJ 위치·여러 개·밖 경로 처리, 기존 폴더 충돌 처리, 물체ID 제안, `AGENTS.md`/`CLAUDE.md` 블록과 기록 문서, 프로젝트 `.gitignore`(권장: `core.bak/`만 제외), OBJ가 바뀐 뒤 다시 실행할 때의 경고, 스킬 갱신 시 해시 비교 → 목록 → 확인 → `core/` 교체와 `core.bak/` 한 칸 → `check` 한 번. 스킬 폴더 구성(`SKILL.md` + 고정 코드)과 이 저장소 안 구조를 정하고 `ott-setup`을 첫 스킬로 올린다. 스펙 사용자 스토리 1~14. `setup-matt-pocock-skills`의 흐름을 본뜨되 의존하지 않는다.

**Blocked by:** 01 파서와 설정 검사 뼈대, 08 `review` 값·형상 검사

**설계 기록:** [스킬 구성과 단계 연결](../../obj-to-threejs-skills/issues/04-skill-structure.md), [프로젝트 폴더 규약](../../obj-to-threejs-skills/issues/05-project-layout.md), [설정 JSON과 고정 코드의 버전 관리](../../obj-to-threejs-skills/issues/25-versioning.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** ready-for-agent

- [ ] 빈 폴더에서 `ott-setup`을 따르면 `obj/`, `core/`(+`MANIFEST`), 기록 문서, `AGENTS.md` 블록이 생기고 `check`가 돈다.
- [ ] Node가 없거나 버전이 낮으면 아무 파일도 만들지 않고 설치 안내와 함께 멈춘다.
- [ ] 이미 있고 이 스킬이 만든 것이 아닌 `core/`·`lib/`·`config.json`은 덮어쓰지 않고 안내한다.
- [ ] `core/` 해시가 다르면 바뀐 파일 목록을 보여 주고 확인 뒤에만 교체하며 `core.bak/`는 한 칸만 유지한다. `config.json`·`ext/`·`screen/`·`obj/`는 건드리지 않는다.
- [ ] OBJ가 바뀐 프로젝트에서 다시 실행하면 지워질 것을 경고하고 거절하면 아무것도 안 바뀐다.
- [ ] 스킬은 `name`·`description`만 필수인 표준 `SKILL.md`이고 모델 호출 금지 표시가 있다(Claude Code는 플래그, 그 밖은 `description`).
- [ ] Windows에서 복사로 설치되고 `.claude/skills/`·`.agents/skills/` 양쪽 위치를 안내한다.
