# 화면 파일과 고정 코드의 연결 약속

Type: prototype
Status: resolved
Blocked by: 19

## Question

화면 파일은 어떤 파일(HTML·CSS·JS)이고 어디에 놓이며, 고정 코드는 무엇을 제공하는가? 후보: 슬라이더의 값·한계·원인 읽기와 값 바꾸기, 지금 조절하는 슬라이더 고르기, 치수 이름표(보일 것·위치·클릭), 3D 가림 영역, 되돌리기·시점·분해·전체 화면·보내기·공유 동작, 3D 장면에 덧그리기. 기본 레이아웃(D안)도 같은 약속으로 만든 화면 파일이어야 하는가? 고정 코드를 갱신해도 화면 파일이 계속 동작하려면 무엇을 바꾸지 않아야 하는가? [레이아웃 수정 스킬의 범위](19-layout-edit.md) 참고.

## Answer

프로토타입 [screen-contract](../prototypes/screen-contract/index.html)의 모양을 따른다. 사용자가 추천안 전부를 받아들였다.

### 파일과 위치

- 화면 파일은 프로젝트의 `screen/`에 있는 `index.html`·`screen.css`·`screen.js`다. classic 스크립트를 쓰고 별도 빌드는 없다.
- `ott-build`가 `core/`와 함께 `lib/`로 복사한다. `lib/` 안의 정확한 배치는 [프로젝트 폴더 규약](05-project-layout.md) 재검토 때 정한다.

### 기본 레이아웃

- 기본 레이아웃(D안)도 같은 약속만 쓰는 화면 파일이다.
- `screen/`이 없을 때만 복사한다. 고정 코드를 갱신해도 `screen/`은 건드리지 않는다. 어느 스킬이 복사하는지는 구현 명세(`to-spec`)에서 정한다.

### 고정 코드가 제공하는 것

화면은 `OTT.start({ contract, view })`가 돌려주는 `ott`만 쓴다. `view`는 3D를 그릴 요소 하나다.

| 구분 | 기능 |
| --- | --- |
| 읽기 | `state`(슬라이더의 값·한계·원인, 전체 치수, 마감, 파츠 목록, 지금 조절하는 슬라이더, 분해·되돌리기 상태), `subscribe` |
| 바꾸기 | `set`, `commit`, `setActive`, `setFinish`, 파츠 강조 |
| 버튼 동작 | `undo`, `redo`, `resetView`, `setExploded`, `fullscreen`, `share`, `submit` |
| 3D | `setInsets`(가림 영역), `dimensions`(치수 이름표), `three.overlay`(덧그리기) |

3D 그리기, 시점 조작, 값 보내기, 테마·강조색 받기는 고정 코드가 한다.

파츠 목록과 파츠 강조는 프로토타입에 없다. 함수 이름과 값의 정확한 형태는 구현 명세(`to-spec`)에서 확정한다.

### 치수 이름표

고정 코드가 만들고 위치를 잡는다. 화면은 모양(CSS `.ott-dim`), 보일 것, 글자, 클릭 동작만 정한다.

### 갱신해도 안 깨지는 규칙

- 약속에 번호를 둔다. 같은 번호 안에서는 추가만 한다.
- 이름을 지우거나 뜻을 바꾸면 번호를 올린다. `ott-` 클래스 이름도 약속에 들어간다.
- 화면이 더 높은 번호를 요구하면 고정 코드는 알리고 멈춘다.
- `ott.three`로 three.js를 직접 쓰는 부분은 보장하지 않는다.

### 검사용 표시

화면은 값을 보여 주는 곳에 `data-ott-value="<슬라이더 id>"`를 붙인다. `ott-review`가 비교에 쓴다.

### 확인 범위

헤드리스 Chrome에서 두 화면의 첫 화면만 확인했다. 조작과 360×600은 확인하지 않았다. 프로토타입의 모델·한계 계산·내보내기 메시지는 가짜이며 형식 결정이 아니다.

## Comments

- [레이아웃 수정 스킬의 범위](19-layout-edit.md): 기본값을 유지해도 사용자의 레이아웃이다. 고정 코드를 갱신해 기본값이 바뀌어도 기존 프로젝트의 화면이 바뀌지 않아야 하므로, 기본 레이아웃도 프로젝트의 화면 파일로 둘지 정한다.
- 프로토타입(사용자가 제안을 받아들임): [screen-contract](../prototypes/screen-contract/index.html) — 가짜 고정 코드(`core/ott.js`) 하나에 기본 화면(`screen-default/`)과 전혀 다른 화면(`screen-steps/`)을 붙임. 더블클릭, 인터넷 필요.
  - 제안 1: 프로젝트의 `screen/`에 `index.html`·`screen.css`·`screen.js`(classic 스크립트, 빌드 없음). `ott-build`가 `lib/`로 복사.
  - 제안 2: 기본 레이아웃도 같은 약속의 화면 파일. `screen/`이 없을 때만 복사하고, 고정 코드 갱신은 건드리지 않음.
  - 제안 3: 화면은 `OTT.start({contract, view})`가 돌려주는 `ott`만 씀. 읽기(`state`, `subscribe`), 바꾸기(`set`, `commit`, `setActive`, `setFinish`), 동작(`undo`, `redo`, `resetView`, `setExploded`, `fullscreen`, `share`, `submit`), 화면(`setInsets`, `dimensions`, `three.overlay`). 값 보내기·테마·강조색·3D 그리기·시점 조작은 고정 코드.
  - 제안 4: 치수 이름표는 고정 코드가 만들고, 화면은 CSS(`.ott-dim`)·보일 것·글자·클릭만 정함.
  - 제안 5: 약속 번호를 두고 같은 번호 안에서는 추가만. 이름 삭제·뜻 변경은 번호를 올림. `ott.three`(three.js 직접 사용)는 보장 밖.
  - 제안 6: 화면은 값을 보여 주는 곳에 `data-ott-value="<슬라이더 id>"`를 붙임(`ott-review`가 비교).
  - 확인 범위: 헤드리스 Chrome에서 두 화면의 첫 화면만 확인. 조작과 360×600은 확인 안 함.

- [붙이기 안내 wizard](14-embed-wizard.md): 기본 레이아웃을 복사할 때 원본은 전역 `~/.ott/screen/`이 있으면 그것, 없으면 스킬 기본값이다(프로젝트에 `screen/`이 있으면 복사하지 않음). 전역 화면의 약속 번호가 다르면 알림 후 스킬 기본값을 쓴다. [ADR-0003](../../../docs/adr/0003-global-user-defaults.md)
