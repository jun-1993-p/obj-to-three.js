# 고정 스크립트의 실행 환경

Type: grilling
Status: resolved
Blocked by: 12

## Question

검사기, `spec.md`의 표와 JSON 블록을 만드는 스크립트, `ott-review`가 조절기를 실행해 비교하는 도구는 어떤 실행 환경에서 도는가? 후보: Node.js 필수, Python, 브라우저에서 여는 검사 페이지. 사용자 프로젝트에 설치를 요구하는 것, 없을 때의 처리, `ott-setup`이 확인할 것을 정한다.

## Answer

고정 스크립트는 **Node.js 20 LTS 이상 하나**로 통일한다. Python은 쓰지 않는다. 파서 교체 여부는 [OBJ 파서를 오픈소스로 교체할지](22-obj-parser-choice.md)에서 따로 정하며, 어느 쪽이든 Node와 브라우저에서 같은 코드로 돌아야 한다.

### 설치 요구

- 사용자 프로젝트에 요구하는 것은 Node.js뿐이다. `npm install`은 없고, 스크립트는 Node 내장 모듈만 쓴다.
- 스크립트는 `core/`에 두고 `lib/`에는 복사하지 않는다(`lib/`는 브라우저용 파일만). 그래서 조절기를 붙이고 쓰는 쪽은 Node가 필요 없다.

### 진입점

`node core/ott.mjs <명령>` 하나에 하위 명령 세 개를 둔다.

- `check`: 설정 JSON 검사기
- `spec`: `spec.md`의 표와 JSON 블록 생성
- `review`: `ott-review`의 실행 비교

출력 문장은 `[오류|알림] /경로: 한국어 문장` 한 형식이다([설정 JSON 형식](11-config-json.md)).

### `ott-review`의 실행 방식

- 값과 형상 비교(`measure`로 잰 값, 파츠 형상)는 브라우저 없이 Node에서 같은 엔진으로 돈다.
- 화면 확인(화면 깨짐, `data-ott-value` 누락)만 헤드리스로 쓸 수 있는 Chrome·Edge가 있을 때 한다. 없으면 `확인 못 함`으로 `review.md`에 적는다. 브라우저 설치를 요구하지 않는다.

### Node가 없을 때

`ott-setup`은 Node 20 이상을 못 찾으면 설정 파일을 하나도 만들지 않고 멈춰 설치를 안내한다. 대체 환경은 두지 않는다.

### `ott-setup`이 확인할 것

1. Node 버전 20 이상
2. 헤드리스로 쓸 수 있는 브라우저 유무(없으면 알림만, 오류 아님). 설정 JSON에 저장하지 않고 `ott-review`가 매번 다시 찾는다.
3. 기존 `core/`·`lib/`·`config.json`과의 충돌([프로젝트 폴더 규약](05-project-layout.md))

> **정정 ([23번](23-build-records.md))**: `review.md`·`리뷰.md`는 없다. 기록은 대화 보고와 `spec.md` 항목 끝 `(상태: 이유 한 줄)` 표시로 남긴다. `ott-review`는 `ext/`·`screen/`만 고치고, `config.json`·`spec.md`는 고치지 않고 `ott-plan`으로 보낸다.
