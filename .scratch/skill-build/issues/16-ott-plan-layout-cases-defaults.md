# 16: `ott-plan` 레이아웃과 사례, 전역 기본값

**What to build:** `ott-plan`의 레이아웃 부분과 사례·전역 기본값. 처음 실행에서 기본 레이아웃의 예시 화면(HTML)을 보여 주고 바꿀지 묻고, 바꾸겠다면 미리보기를 반복해 확정하며, 그대로 두어도 사용자 레이아웃으로 `config.json`에 기록한다. 나중에 화면만 바꾸려고 부르면 파츠·슬라이더를 다시 추측하지 않는다. `~/.ott/cases/`의 색인을 읽어 맞는 사례 1~3개를 한 줄씩 보여 주고 "그대로 쓸까요?"(기본 그대로 쓰기, 참고만, 안 쓰기)를 묻고 `marks`에 기록한다. 끝에서 수정한 기본 레이아웃을 `~/.ott/screen/`에 저장할지 묻는다(기본 저장 안 함, 전역 파일 없거나 깨지면 빈 기본값). 스펙 사용자 스토리 28~31, ADR-0003.

**Blocked by:** 15 `ott-plan` 파츠와 슬라이더, 10 `ott` 연결 약속과 기본 레이아웃

**설계 기록:** [레이아웃 수정 스킬의 범위](../../obj-to-threejs-skills/issues/19-layout-edit.md), [사례 자료 활용 방식](../../obj-to-threejs-skills/issues/15-case-usage.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** resolved

- [x] 미정이 없어도 처음 실행이면 레이아웃을 묻고, 기본값 유지도 미정 없이 `config.json`의 `layout`에 기록된다.
- [x] 화면만 바꾸는 호출에서 `parts`·`sliders`가 바뀌지 않는다.
- [x] 전역 화면의 약속 번호가 다르면 알림 후 스킬 기본값을 쓴다.
- [x] 사례 선택(그대로/참고만/안 씀)이 `marks`에 기록되고 `ott-build`가 다시 묻지 않는다.
- [x] 화면 안내(연결 약속)는 필요할 때만 읽는 참고 파일로 분리되어 있다.

## 구현 메모

- `plan.mjs`에 명령 넷을 더했다. `preview`(`screen/`이 없으면 기본 레이아웃 복사 후 `plan-preview/`에 조립, `core/ott.mjs build --preview`), `layout <파일>`(`{ layout, screen? }`만 쓰고 다른 키가 있으면 아무것도 안 씀, `layout` 모양이 틀리면 되돌림), `case <파일>`(전역 색인에 있는 사례만, 약속 번호가 다른 사례는 `use` 불가, `cases` + `marks`의 `/cases/<이름>` user), `save-screen`(프로젝트 `screen/`을 `~/.ott/screen/`으로 통째 교체, 쓸 수 없는 화면은 거절). `facts`는 `layout`(`first`·`current`·`screen`·`global`)과 `cases`(`list`·`notes`·`chosen`)를 더 알린다.
- `merge`는 추측에 `layout`·`screen`·`cases`가 있어도 쓰지 않는다(그 경로의 추측 표시도 버림). 화면만 바꾸는 호출은 `layout` 명령만 써서 `parts`·`sliders`가 바뀌지 않는다.
- `config.json` 새 항목: `layout: { from: skill|global, changes: [문장] }`(그대로면 `[]`, 미정 아님), `cases: { <이름>: use|refer|skip }`. 검사기가 모양을 본다. `spec.md`는 레이아웃을 출발점·바꾼 점으로, 사례를 '내장 변형·확장'에 적는다.
- 전역 폴더는 `core/home.mjs`(`OTT_HOME`이 있으면 그 폴더). `build`의 `ensureScreen`이 전역 화면을 먼저 보고, `index.html`·`<!-- ott:core -->` 자리·`OTT.start({ contract })` 번호(고정 코드 `viewer.js`의 `CONTRACT`와 같아야 함) 중 하나라도 어긋나면 알리고 스킬 기본값을 쓴다.
- 사용자 결정: `ott-plan`은 사용자의 허락이 있으면 레이아웃 인터뷰 중에 프로젝트 `screen/`을 직접 고칠 수 있다(고치기 전에 한 번 묻는다). 미리보기와 전역 저장에 실제 화면 파일이 필요해서다. 허락하지 않으면 `changes`에만 적고 `ott-build`가 반영하며, 전역 저장은 `screen/`에 반영된 뒤에만 묻는다. `ott-build`는 `screen/`이 있으면 덮어쓰지 않으므로 그대로 조립된다.
- 사례 형식(색인 줄 `- <이름>: <요약>`, `case.md` 앞머리 키 `symptom`·`features`·`solution`·`caveats`·`contract`)은 `docs/cases.md`에 정했다. 19번이 이 형식으로 쓴다.
- 화면 안내는 `docs/screen.md`·`docs/channel.md`를 `npm run skill`이 `skills/ott-plan/references/`로 복사한다(시험이 같은지 본다). `SKILL.md`는 화면을 고칠 때만 읽으라고 링크한다.
- 시험은 `tests/plan-layout.test.mjs`(스킬 명령), `tests/home.test.mjs`(build의 전역 화면), `check`·`spec` 시험에 한 건씩. 시험 도우미가 `OTT_HOME`을 빈 임시 폴더로 바꿔 개발자 홈 폴더를 읽지 않는다.

## 남긴 것

- AI 층(예시 화면을 보고 인터뷰하며 `screen/`을 고치는 흐름)은 돌리지 않았다. 사람이 돌릴 몫이다.
- `check`는 `screen`(`partList`·`submit`) 모양을 여전히 보지 않는다(10번에서 남긴 것).
- `ott-build`가 `cases`의 `use`를 읽어 `transform.js`를 출발점으로 쓰는 것은 18번 몫이다.
