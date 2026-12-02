# 스킬 구성과 단계 연결

Type: grilling
Status: resolved
Blocked by: 01

## Question

흐름 7단계를 스킬 몇 개로 나누는가? 전체 흐름을 이끄는 진입 스킬을 둘 것인가? 단계 사이에 넘기는 산출물(파일 이름·위치)은 무엇이고, 중간에 끊겼다 다시 시작할 때 AI가 현재 단계를 어떻게 알아내는가?

## Answer

### 스킬 구성

단계마다 스킬을 하나씩 둔다. 앞으로 더 늘 수 있다. 진입 스킬은 없고, 스킬은 합치지 않는다.

| 스킬 | 역할 | 끝나는 조건 | 다음 단계 |
| --- | --- | --- | --- |
| `ott-ask` | 안내 | (단계 아님) | 사람 호출 |
| `ott-setup` | 셋업 | AI 단독, 결과 보고 | 사람 호출 |
| `ott-parts` | 파츠 구분 | 사람 확인 | 사람 호출 |
| `ott-sliders` | 슬라이더 구성 | 사람 확인 | 사람 호출 |
| `ott-spec` | 구현 명세 정리 | 사람 확인 | 사람 호출 |
| `ott-build` | 구현 | AI 단독, 검사기 통과 | 자동(`ott-review`) |
| `ott-review` | 코드 리뷰 | AI 단독, 결과 보고 | 사람 호출 |
| `ott-embed` | 붙이기 안내 | 마법사 | 없음 |

### 발동과 연결

- 모든 스킬은 사용자가 부를 때만 동작한다. Claude Code는 `disable-model-invocation: true`, 다른 AI는 `description`에 같은 뜻을 적는다.
- 사람 확인이 필요 없는 단계끼리만 바로 이어 갈 수 있다. 지금은 `ott-build` → `ott-review` 하나다.
- 이어 갈 때는 나란히 설치된 다음 스킬의 `SKILL.md`를 읽고 따른다. 못 찾으면 그 스킬을 부르라고 안내하고 멈춘다.
- 이어 가더라도 두 스킬은 따로 남는다. 중간에 멈추면 `ott-review`만 따로 부를 수 있어야 한다.
- 각 단계 스킬 끝에 "다음 단계: 자동 / 사람 호출"을 적는다.

### 단계 사이 산출물

- 설정 JSON 하나를 단계마다 키운다(`parts`, `sliders`, `confirmed`).
- 그 밖에 `명세.md`, `리뷰.md`. 마지막 결과물은 조절기 폴더다.
- 단계 스킬은 시작할 때 앞 단계의 확인 표시를 검사하고, 없으면 멈추고 안내한다. 끝날 때 확인 표시를 남기고 다음 스킬을 알려 준다.
- 앞 단계를 다시 하면 뒤 단계의 확인 표시를 지운다.

### 재시작과 안내

`ott-ask`는 `ask-matt`를 본뜬다. 흐름 지도를 보여 주고, 프로젝트 상태를 읽어 현재 단계와 다음 스킬을 알려 준다 (조절기는 프로젝트에 하나, [프로젝트 폴더 규약](05-project-layout.md)). 셋업 전이면 `ott-setup`을 먼저 권한다. 따로 진행 파일은 두지 않는다.

### 셋업

`ott-setup`은 `setup-matt-pocock-skills`에 의존하지 않고 그 흐름(탐색 → 발견 보고 → 섹션별 질문 → 초안 확인 → 쓰기)을 본뜬다.

- OBJ 위치: 안 적었으면 묻고, 되도록 `obj/`에 두게 한다.
- 고정 코드 설치: `ott-setup`이 고정 코드를 들고 있다가 사용자 프로젝트에 설치한다. 다른 스킬은 그 사본을 쓴다.
- `AGENTS.md`/`CLAUDE.md`에 `## OBJ 조절기 스킬` 블록(스킬 목록·경로).
- `docs/agents/obj-configurator.md`에 OBJ·결과물 위치 기록.
- 이슈 트래커·트리아지 라벨 섹션은 뺀다.

### 붙이기 안내

`ott-embed`는 사람 몫 단계만 진행하는 Node 마법사(`node core/ott.mjs embed`)다. 세부는 [붙이기 안내 wizard](14-embed-wizard.md)에서 정했다.

## Comments

- [파츠 구분 단계의 방식](07-part-naming.md)에서 흐름이 바뀌었다. `ott-parts`·`ott-sliders`·`ott-spec`은 `ott-plan`으로 합치고, `ott-attr-edit`을 추가하며, 사람 확인은 필수가 아니다.
- [슬라이더 구성 단계의 방식](08-slider-setup.md): `ott-spec`을 다시 별도 스킬로 둔다. 파일은 `spec.md`·`review.md`. 앞 단계를 다시 해도 `spec.md`는 지우지 않으며 최신 유지는 사람의 책임이다.
- [레이아웃 수정 스킬의 범위](19-layout-edit.md): `ott-layout-edit`를 추가한다(사람이 부름).

- [붙이기 안내 wizard](14-embed-wizard.md): `ott-embed`를 bash 마법사에서 Node 마법사로 바꿨다(`template.sh` 복사 없음).

- [사례 자료 활용 방식](15-case-usage.md) 중 사용자 결정: `ott-layout-edit`는 없앤다([레이아웃 수정 스킬의 범위](19-layout-edit.md)). 스킬 목록에 새로 늘지 않는다.

> **정정 ([23번](23-build-records.md))**: `review.md`·`리뷰.md`는 없다. 기록은 대화 보고와 `spec.md` 항목 끝 `(상태: 이유 한 줄)` 표시로 남긴다. `ott-review`는 `ext/`·`screen/`만 고치고, `config.json`·`spec.md`는 고치지 않고 `ott-plan`으로 보낸다.
