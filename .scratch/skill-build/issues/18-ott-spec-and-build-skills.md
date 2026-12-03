# 18: `ott-spec`과 `ott-build` 스킬

**What to build:** `ott-spec` 스킬(`ott-plan`/`ott-attr-edit`을 마친 같은 대화에서만, 빠진 결정·모순이면 멈추고 `ott-plan`으로 안내, 직접 수정 요청 안 받음, `spec.md`를 자동 삭제 안 함)과 `ott-build` 스킬(`spec.md`와 OBJ 해시 확인, 작업 목록을 위에서부터 진행하며 확인 통과 직후에만 체크, 멈추면 `(멈춤: 이유)`, 끊기면 첫 미체크 항목부터 이어서, 설정 블록과 `config.json`이 다르면 블록으로 덮어쓰고 대화 보고, 구간·내장 변형 기준점·확장 변형 항목만 고침, 그 밖은 `ott-plan`으로 보냄, `model.js` 쓰기와 `lib/` 조립, 화면 파일과 `ext/` 작성, 끝나면 `ott-review` 자동 이어 가기). 스펙 사용자 스토리 45~58.

**Blocked by:** 07 `spec` 명령, 09 three.js 번들과 뷰어 뼈대, 14 `ott-setup`과 코어 갱신

**설계 기록:** [구현 명세 체크리스트 형식](../../obj-to-threejs-skills/issues/12-spec-checklist.md), [`ott-build`가 남기던 기록의 자리](../../obj-to-threejs-skills/issues/23-build-records.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** ready-for-agent

- [ ] `spec.md`가 없으면 `ott-build`가 실행되지 않고 `ott-spec`을 안내한다.
- [ ] OBJ 해시가 어긋나면 멈추고 `ott-setup`을 안내한다.
- [ ] 항목이 확인을 통과하기 전에는 체크되지 않는다.
- [ ] 슬라이더 구성·범위·파츠 이름·`marks`는 `ott-build`가 고치지 못하고 멈춘다.
- [ ] 다음 스킬을 못 찾으면 이어 가지 않고 `ott-review`를 부르라고 안내한다.
- [ ] 합성 OBJ로 AI 층을 돌려 `lib/`가 만들어지고 `review`의 값·형상 검사를 통과한다(사람이 돌림).
