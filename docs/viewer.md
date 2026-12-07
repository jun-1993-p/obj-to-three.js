# 조절기 뷰어와 three.js 번들

## 번들 만들기(이 저장소에서만)

`npm run bundle`(`build/bundle.mjs`)이 두 파일을 `core/`에 만든다. 둘 다 커밋해 스킬에 동봉하고, 사용자 프로젝트에서는 빌드하지 않고 복사만 한다.

- `core/three.min.js`: three.js r187과 `OrbitControls`를 전역 `THREE`로 내는 미니파이 IIFE 한 파일. CDN과 모듈을 쓰지 않는다. three 버전이 0.187.0이 아니면 빌드가 멈춘다.
- `core/engine.js`: `core/engine.mjs`를 전역 `OTT_ENGINE`으로 내는 IIFE. 머리 주석에 `engine.mjs` 해시를 적고, 시험(`tests/build.test.mjs`)이 지금 `engine.mjs`와 같은지 본다. `engine.mjs`를 고치면 `npm run bundle`을 다시 돌린다.

## `lib/` 만들기

`node core/ott.mjs build [프로젝트 폴더]`가 `lib/`를 통째로 다시 만든다(`core/lib.mjs`).

- 먼저 설정 검사를 돌리고, OBJ 해시(줄바꿈을 LF로 맞춘 sha256)가 `config.json`의 `model.hash`와 다르거나 없으면 아무것도 쓰지 않고 `ott-setup`을 안내한다.
- 넣는 것: `core/`의 브라우저용 파일(`three.min.js`, `engine.js`, `viewer.js`), `model.js`(`window.OTT_MODEL`, 파서 버전, 좌표는 소수 둘째 자리로 반올림, 파츠별 꼭짓점과 면 인덱스), `config.js`(`window.OTT_CONFIG`), `ext/` 복사본, 화면 파일(`screen/`의 파일을 `lib/` 바로 아래로), `ott-build.json`(만들 때의 `core/` 해시, OBJ 해시, 파서 버전. `ott-review`가 모두 통과해 닫으면 리뷰 통과 표시 `review: { config: config.json 해시 }`를 더하고, `lib/`를 다시 만들면 사라진다. `ott-embed`와 `ott-ask`가 본다). Node 스크립트는 넣지 않는다.
- `lib/index.html`은 `screen/index.html`의 `<!-- ott:core -->` 자리에 고정 코드·모델·설정·확장 `<script>`를 넣은 것이다. `screen/`이 없으면 기본 레이아웃(`core/screen-default/`)을 먼저 복사한다. 화면 파일과 연결 약속은 [screen.md](screen.md).
- `model.js`가 5MB를 넘으면 알린다(막지는 않는다).
- `check`와 `review`는 `ott-build.json`의 `core/` 해시가 지금 `core/`와 다르면 "다시 구현하세요" 알림을 낸다.

## 실행 환경

- 모든 파일이 classic 스크립트라 `fetch` 없이 `file://`로 바로 열리고, 올린 뒤에는 `allow-same-origin` 없는 sandbox iframe에서도 열린다.
- `file://` 문서 안의 sandbox iframe으로 `file://`의 `lib/`를 여는 경우는 Chrome이 로컬 파일을 막아 열리지 않는다. 로컬 미리보기는 `lib/index.html`을 직접 연다.
- **WebGL 2가 필요하다.** WebGL 2가 없는 브라우저는 지원하지 않고, 그리지 않은 채 안내 문장만 보인다.

## 조명과 색(r187 기준)

r155 이후 three.js는 색 관리가 켜져 있고 빛 세기가 물리 단위다. 옛 사례의 조명 값을 그대로 쓰면 어둡거나 바랜다. 뷰어는 r187에 맞춰 다음 값을 쓴다(`core/viewer.js`).

- 출력 `SRGBColorSpace`, 톤 매핑 `NeutralToneMapping`, 노출 1
- 캔버스는 투명하고 배경은 화면의 `view` CSS 배경이다(기본 레이아웃 `#f3f2ef`)
- `HemisphereLight(#ffffff, #b8b2a8, 1.6)`, 주광 `DirectionalLight(#ffffff, 2.2)`(앞 위 오른쪽), 보조광 `DirectionalLight(#ffffff, 0.6)`(뒤 왼쪽)
- 재질 `MeshStandardMaterial(#c9b79c, roughness 0.72, metalness 0)`, 양면. 마감(`finishes[].color`, 선택 `roughness`·`metalness`)이 있으면 그 값

## 시험

`tests/build.test.mjs`는 헤드리스 Chrome/Edge가 있으면(`OTT_BROWSER`로 경로 지정 가능) 첫 화면 스크린샷이 비어 있지 않은지 `file://`과 sandbox iframe(로컬 http) 두 경우로 본다. `tests/screen.test.mjs`는 `lib/`에 시험용 프로브를 넣어 기본 레이아웃을 조작하고(`--dump-dom`) 360×600·1280×800 레이아웃을 본다. 헤드리스 창은 폭 500보다 좁아지지 않아 360×600은 그 크기의 iframe으로 연다. `tests/channel.test.mjs`는 같은 프로브(`tests/helpers.mjs`의 `runProbe`)로 통로 메시지를 로컬 http 부모 페이지·단독(file://, http)에서 받아 본다([channel.md](channel.md)). `tests/review-screen.test.mjs`는 `review`의 화면 검사([screen.md](screen.md))를 출력 문장으로 본다. 브라우저 찾기·띄우기·로컬 http(`core/browser.mjs`)는 시험과 `review`가 함께 쓴다. 통로 메시지의 세부(순서·origin·주소 인자)는 `review`가 보지 않으므로 시험의 프로브(`runProbe`)에 남긴다. 브라우저가 없으면 브라우저 시험만 건너뛴다.
