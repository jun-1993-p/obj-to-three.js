# 18: `ott-spec`과 `ott-build` 스킬

**What to build:** `ott-spec` 스킬(`ott-plan`/`ott-attr-edit`을 마친 같은 대화에서만, 빠진 결정·모순이면 멈추고 `ott-plan`으로 안내, 직접 수정 요청 안 받음, `spec.md`를 자동 삭제 안 함)과 `ott-build` 스킬(`spec.md`와 OBJ 해시 확인, 작업 목록을 위에서부터 진행하며 확인 통과 직후에만 체크, 멈추면 `(멈춤: 이유)`, 끊기면 첫 미체크 항목부터 이어서, 설정 블록과 `config.json`이 다르면 블록으로 덮어쓰고 대화 보고, 구간·내장 변형 기준점·확장 변형 항목만 고침, 그 밖은 `ott-plan`으로 보냄, `model.js` 쓰기와 `lib/` 조립, 화면 파일과 `ext/` 작성, 끝나면 `ott-review` 자동 이어 가기). 스펙 사용자 스토리 45~58.

**Blocked by:** 07 `spec` 명령, 09 three.js 번들과 뷰어 뼈대, 14 `ott-setup`과 코어 갱신

**설계 기록:** [구현 명세 체크리스트 형식](../../obj-to-threejs-skills/issues/12-spec-checklist.md), [`ott-build`가 남기던 기록의 자리](../../obj-to-threejs-skills/issues/23-build-records.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** ready-for-human

- [x] `spec.md`가 없으면 `ott-build`가 실행되지 않고 `ott-spec`을 안내한다.
- [x] OBJ 해시가 어긋나면 멈추고 `ott-setup`을 안내한다.
- [x] 항목이 확인을 통과하기 전에는 체크되지 않는다.
- [x] 슬라이더 구성·범위·파츠 이름·`marks`는 `ott-build`가 고치지 못하고 멈춘다.
- [x] 다음 스킬을 못 찾으면 이어 가지 않고 `ott-review`를 부르라고 안내한다.
- [ ] 합성 OBJ로 AI 층을 돌려 `lib/`가 만들어지고 `review`의 값·형상 검사를 통과한다(사람이 돌림).

## 구현 메모

- `ott-spec`: `SKILL.md` + `scripts/spec.mjs`. `ready`는 빠진 결정(설정 검사 오류, OBJ 해시, 지시 원문·슬라이더·레이아웃 없음)을 `[오류]`로, 남은 미정과 옛 `spec.md`의 상태 표시를 `[알림]`으로 낸다. `write <문장.json>`은 `ready`를 통과할 때만 `core/spec.mjs`의 `renderSpec`으로 `spec.md`를 쓴다. 문장은 절 제목 → 글이고, 절 제목이 아닌 키·제목 줄·체크 항목·생성 블록 표시는 거절한다. 같은 대화인지·모순·수정 요청 거절은 AI가 `SKILL.md`대로 판단한다(스크립트로 알 수 없음). `spec.md`를 지우는 명령은 없다.
- `ott-build`: `SKILL.md` + `scripts/build.mjs` + `references/extension.md`(확장 약속 1), `references/screen.md`·`channel.md`(`npm run skill`이 `docs/`에서 복사).
  - `start`: `spec.md`·설정 블록·OBJ 해시(블록 기준)·작업 목록이 블록에서 나온 것과 같은지 본 뒤에만 쓴다. `config.json`이 블록과 다르면 블록으로 덮어쓰고 `[덮어씀] 경로: 이전 → 블록`을 낸다. `screen/`이 없으면 기본 레이아웃을 복사한다.
  - `verify`/`tick`: 항목 종류마다 확인한다. 파츠·구간·내장 변형·마감은 그 경로의 설정 검사 오류다. 형상 유지·슬라이더·부착 관계·확장은, 엔진이 쓰는 설정이 통과한 뒤(마감·화면·레이아웃·확인할 동작 오류는 막지 않음) `review`의 값·형상 점검(슬라이더 세 점) 중 그 경로의 오류다. 부착 관계는 모든 슬라이더 경로를 보고, 단위가 미정이면 실패다. 따라 바뀌는 치수는 슬라이더마다 한계 양 끝에서 재어, 어느 슬라이더로든 바뀌고 하한 밑으로 가지 않는지 본다. 화면은 조립할 수 있는지, 마지막 항목은 `lib/`가 지금의 `core/`·OBJ·설정·화면·확장으로 만든 것인지 본다. OBJ 해시는 `config.json`과 설정 블록 양쪽과 견준다. `tick`은 위 항목이 모두 체크돼 있고 확인을 통과할 때만 체크하고 상태 표시를 지운다. 마지막 항목이면 나란히 설치된 `ott-review/SKILL.md`를 찾아 다음 단계를 알린다.
  - `stop`: `(멈춤: 이유)`를 붙인다. `edit`: `bands`(통째, 늘이는 양 이름 `grow`의 모음은 그대로), `builtins`의 `points`, `extensions`(통째)만 받고 사람이 정한 경로는 거절한다. 새 `spec.md`를 다 만든 뒤 두 파일을 쓴다. `config.json`과 블록을 함께 바꾸고, 다시 만든 `spec.md`에 글이 같은 항목의 체크를 옮긴 뒤 체크된 항목을 다시 확인해 처음 실패한 항목부터 아래를 푼다.
- `core/spec.mjs`: `workPlan(config)`(항목 종류 `kind`·`ref`·글), `markWorkItem`(체크·상태 표시 쓰기), `carryWorkMarks`, `SPEC_SECTIONS`를 더했다. `spec.md` 출력은 그대로다. `ott-review`(19)도 체크를 풀 때 `markWorkItem`을 쓸 수 있다.
- 시험: `tests/spec-skill.test.mjs`, `tests/build-skill.test.mjs`(설치한 스킬 폴더에서 스크립트를 돌림).

## 남긴 것

- 마지막 합격 조건(AI 층)은 사람이 돌린다.
- `ott-review`가 아직 없어 "자동으로 이어 가기"는 시험용 `SKILL.md`로만 확인했다.
- `layout.changes`가 `screen/`에 반영됐는지는 스크립트가 판정하지 못한다(AI가 반영하고 `ott-review`가 브라우저로 본다).
