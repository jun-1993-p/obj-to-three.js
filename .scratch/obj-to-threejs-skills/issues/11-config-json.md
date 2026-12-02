# 설정 JSON 형식

Type: prototype
Status: resolved
Blocked by: 06, 07, 08, 17, 19

## Question

AI가 상품마다 쓰는 설정 JSON은 어떤 모양인가? 사례 세 개(table_basic, Ostrich-Table, stool1)를 이 형식으로 옮겨 써 보고, 파츠 대응표·늘이는 구간·형상 유지·슬라이더 정의·한계·확인이 필요한 판단을 모두 담을 수 있는지 확인한다. 검사기의 오류 문장 형식도 정한다.

## Answer

프로토타입 [config-json](../prototypes/config-json/index.html)의 모양을 따른다. 사용자가 추천안 전부를 받아들였다.

### 최상위 항목

| 항목 | 내용 |
| --- | --- |
| `format` | 형식 번호 |
| `product` | 상품ID, 이름 |
| `model` | OBJ 경로, 단위, 위 축, 정면 각도 |
| `done` | 끝낸 단계 |
| `instruction` | 슬라이더 지시 원문 |
| `parts` | 원래 이름 → 역할 이름, 묶음, 바운딩박스, 형상 유지(`keep`), 간섭용 상자(`hitboxes`) |
| `bands` | 늘이는 구간: `axis`, `range`, `grow`, `moves`, `label` |
| `builtins` | 내장 변형: 이름, 파츠, 기준점 |
| `extensions` | 확장 변형(`parts`)·확장 검사(`pairs`): `file`, `params` |
| `sliders` | `label`, `measure`, `adjust`, 바깥 범위(`min`, `max`), `step`, 연동(`also`), `thickness`, `choices` |
| `follows` | 따라 바뀌는 치수 (하한 `min` 가능) |
| `rules` | 부착 관계 |
| `finishes` | 마감 (선택) |
| `screen` | 파츠 목록 표시, 보내기 버튼 |
| `layout` | 레이아웃 결정 |
| `marks` | 미정과 사람이 정한 값 |

### 정한 규칙

- 좌표와 늘이는 양은 OBJ 단위, 슬라이더 값과 범위는 mm다.
- 같은 `grow` 이름의 구간은 같은 양만큼 늘어난다. `moves`(`after`·`both`·`before`)는 밀려나는 쪽, `label`은 한계의 원인이다.
- 슬라이더는 모두 "잰 치수(`measure`) + 조절할 늘이는 양(`adjust`)" 한 가지 모양이다. 원본값은 적지 않고 계산한다. 고정 코드는 모든 슬라이더 값을 함께 풀어, 다른 슬라이더를 바꿔도 정한 값을 지킨다.
- `thickness` 슬라이더는 `min`을 생략하면 원본이 하한이다. 원본보다 낮은 `min`은 `marks`에 `user`가 있어야 한다.
- 미정과 사람이 정한 값은 항목 안이 아니라 `marks`에 JSON 경로로 모은다. 미정은 `open`(이유)과 `options`(후보), 사람이 정한 값은 `user`다. 없는 경로는 검사기가 알린다.
- 검사기 문장은 `[오류|알림] /JSON 경로: 무엇이 틀렸는지. 어떻게 고치는지.`다. 오류는 구현을 막고 알림은 막지 않는다.

항목 안의 정확한 이름과 필수 여부, `done`의 값, `rules`의 종류는 구현 명세(`to-spec`)에서 확정한다. 프로토타입의 검사기와 계산 코드는 버릴 코드이며 고정 코드의 설계가 아니다.

### 확인 범위

- 사례 세 개를 이 형식으로 옮겨 검사 오류 0을 확인했다. 원본과 다른 값 두 벌에서 원래 조절기의 변형식과 꼭짓점을 비교했다. 두 사례는 일치(0.001mm 이하), 한 사례는 꼭짓점 위치가 일부 다르고 파츠별 부피·겉넓이·상자는 같았다(렌더 확인 안 함).
- 확인 안 함: 한계 자동 계산, 간섭과 `hitboxes`, `rules`, `follows.min`, 확장 변형·검사, `keep`이 필요한 실제 상품, 폭 0 구간을 쓰는 실제 상품.

## Comments

- [파츠 구분 단계의 방식](07-part-naming.md): `confirmed`는 단계 완료 여부와 항목별 미정 표시·사람이 정한 값 표시로 다시 설계한다. 파츠 항목(원래 이름, 역할 이름, 묶음, 바운딩박스), 슬라이더 지시 원문, 고객 화면 파츠 표시 설정, 상품ID를 담는다.
- [슬라이더 구성 단계의 방식](08-slider-setup.md): `ott-plan`은 답을 받는 즉시 설정에 적는다. 담을 것: 연동 슬라이더, 따라 바뀌는 치수, 슬라이더별 고를 수 있는 값 목록(선택), 바깥 범위, 두께 하한을 낮춘 확인.

- [뷰어 틀과 박스 형태](09-viewer-box.md): 설정에 필요한 표시 항목: 마감(있을 때만 표시), 파츠 목록 켜기(기본 끔), 보내기 버튼 끄기(기본 켬).
- [레이아웃 수정 스킬의 범위](19-layout-edit.md): 설정에 레이아웃 결정을 적는 자리가 필요하다.

- [확장 변형의 입출력 약속](17-extension-contract.md): 설정에 `extensions: [{ file, parts 또는 pairs, params }]`가 필요하다. 설정 형식도 "필요한 것만 정하고 푸는 방법은 묶지 않기" 원칙을 따른다.

- 프로토타입(사용자 반응 대기): [config-json](../prototypes/config-json/index.html) — 설정 JSON 시안, 작은 검사기(`check.js`), 지어낸 예시(`sample.js`). 더블클릭, 인터넷 불필요. 사례 세 개를 옮긴 파일은 로컬 전용 `references/config-prototype/`에 있고, 있으면 화면에 함께 보임.
  - 제안 1: 최상위 항목은 `format`, `product`, `model`(OBJ 경로·단위·위 축·정면 각도), `done`, `instruction`, `parts`, `bands`, `builtins`, `extensions`, `sliders`, `follows`, `rules`, `finishes`, `screen`, `layout`, `marks`. 파츠는 원래 이름, 구간·슬라이더는 id를 키로 씀.
  - 제안 2: 좌표와 늘이는 양은 OBJ 단위, 슬라이더 값과 범위는 mm.
  - 제안 3: 구간은 `{axis, range, grow, moves, label}`. 같은 `grow` 이름의 구간은 같은 양만큼 늘어남. `moves`는 `after`/`both`/`before`, `label`은 한계의 원인.
  - 제안 4: 슬라이더는 모두 "잰 치수 + 조절할 늘이는 양" 한 가지 모양(`measure`, `adjust`). 원본값은 적지 않고 계산. 고정 코드가 모든 슬라이더 값을 함께 풀어, 다른 슬라이더를 바꿔도 값이 유지됨. 연동은 `also`, 두께는 `thickness`(`min`을 생략하면 원본), 값 목록은 `choices`.
  - 제안 5: 미정과 사람이 정한 값은 `marks`에 JSON 경로로 모음(`open`+`options` 또는 `user`).
  - 제안 6: 검사기 문장은 `[오류|알림] /JSON 경로: 무엇이 틀렸는지. 어떻게 고치는지.` 오류는 구현을 막고 알림은 막지 않음.
  - 확인 범위(node): 사례 세 개가 시안으로 검사를 통과(오류 0). 원본과 다른 값 두 벌에서 원래 조절기의 변형식과 꼭짓점을 비교해, 두 사례는 일치(0.001mm 이하), 한 사례는 평평한 면 안의 꼭짓점 위치만 다르고 파츠별 부피·겉넓이·상자가 같음. 화면은 헤드리스 Chrome의 첫 화면만 확인.
  - 확인 안 한 것: 한계 자동 계산, 간섭, `rules`, `follows.min`, `hitboxes`의 간섭 효과, 확장 변형·검사, 형상 유지(`keep`)가 필요한 실제 상품. 인수인계의 트럭 사례(폭 0 구간·형상 유지·부착 관계)는 OBJ가 없어 옮기지 않음.

- [구현 명세 체크리스트 형식](12-spec-checklist.md): 바뀐 것: `marks`의 `user`는 `true` 대신 질문과 답의 원문을 담고, 확인할 동작 문장 목록 항목이 늘어난다.

> **정정 (spec.md)**: 쇼핑몰에 한정하지 않으려고 `product`·`productId`·상품ID를 `item`·`itemId`·물체ID로 바꾼다. 아래 본문은 기록으로 두고, 앞으로는 바뀐 이름으로 읽는다.
