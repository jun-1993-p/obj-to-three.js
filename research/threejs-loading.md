# three.js 불러오는 방식 조사

조사일: 2026-11-27. 질문: 조절기 고정 코드가 three.js를 어떻게 불러와야 하는가.
조절기는 제품별 정적 폴더(페이지 + OBJ + 고정 JS)이고, 남의 쇼핑몰 페이지에 iframe으로 들어간다.

## 1. 현재 상태 (사실)

| 항목 | 내용 | 출처 |
|---|---|---|
| 최신 버전 | r187 (npm `three@0.187.0`, 2026-10-30 배포) | https://github.com/mrdoob/three.js/releases/tag/r187 , https://registry.npmjs.org/three/latest |
| `examples/js` 제거 | r148에서 삭제. 애드온은 `examples/jsm` ES 모듈로만 제공. jsDelivr에서 `three@0.148.0/examples/js/controls/OrbitControls.js`는 404 | https://github.com/mrdoob/three.js/wiki/Migration-Guide (147 → 148) |
| `build/three.min.js`·`three.js`(UMD) | r150에서 deprecated, r161에서 삭제. `three@0.160.0/build/three.min.js`는 200, `0.161.0`은 404 | Migration Guide (149 → 150, r160 → r161) |
| 코어 분리 | r171에서 WebGL/WebGPU 진입점 코드 분할. `three.module.js`가 `./three.core.js`를 import 함 (파일 2개가 한 쌍) | https://github.com/mrdoob/three.js/releases/tag/r171 , r187 `build/three.module.js` 첫 줄 |
| 패키지의 min 파일 | r187 npm 패키지 `build/`에는 미니파이 파일이 없다(`three.module.js`, `three.core.js` 등만). jsDelivr의 `.min.js`는 jsDelivr가 즉석 생성한 것이고, 파일 머리말에 "Do NOT use SRI with dynamically generated files"라고 적혀 있다 | https://data.jsdelivr.com/v1/packages/npm/three@0.187.0 |
| 공식 권장 | npm + 빌드 도구가 "대부분의 사용자에게 권장". 대안은 CDN + import map(`three` → `build/three.module.js`, `three/addons/` → `examples/jsm/`). "모든 의존성을 같은 버전·같은 CDN에서", "CDN이 내려가면 사이트도 멈춘다"고 명시. 로컬 서버 필요(파일 더블클릭은 보안상 일부 기능 불가) | https://threejs.org/manual/#en/installation (원문: https://github.com/mrdoob/three.js/blob/r187/manual/pages/installation.html) |
| 업그레이드 권고 | "10 릴리스 단위로 올려라. deprecation 경고가 10 릴리스 유지된다" | Migration Guide 머리말 |

## 2. 0.147 이후 조절기에 영향 있는 API 변경

출처는 모두 Migration Guide(https://github.com/mrdoob/three.js/wiki/Migration-Guide)의 해당 구간.

- **색 공간 (r152)**: `renderer.outputEncoding` → `renderer.outputColorSpace`(기본 `SRGBColorSpace`). `Texture.encoding` → `Texture.colorSpace`, `sRGBEncoding` → `SRGBColorSpace`, `LinearEncoding` → `LinearSRGBColorSpace`. `ColorManagement.enabled` 기본값 `true`. 즉 머티리얼에 넣는 hex 색은 sRGB로 해석돼 자동 변환된다. r187 빌드에 `outputEncoding` 문자열은 아예 없다(직접 grep 확인).
- **조명 (r150 → r155)**: r150에서 `physicallyCorrectLights = true`가 `useLegacyLights = false`로 바뀌었고, r155부터 `useLegacyLights`는 기본 `false`·deprecated. r187 빌드에는 두 속성 모두 없다. 그래서 0.147 프로토타입의 광원 `intensity`는 그대로 쓰면 밝기가 달라진다. 수치를 다시 맞춰야 한다(보정 방법은 아래 포럼 글 참고). 참고: https://discourse.threejs.org/t/updates-to-lighting-in-three-js-r155/53733
- **톤 매핑 (r155)**: `renderer.toneMapping` 인라인 톤 매핑은 화면에 직접 그릴 때만 적용.
- **RoomEnvironment**: r187 생성자는 인자가 없다(`new RoomEnvironment()`). r183에서 씬 내부 위치가 바뀌어 PMREM 조명 결과가 달라졌다. r187에서 PMREM이 큐브 렌더 타깃 기반으로 바뀌어 반사 모양이 "약간" 달라졌다.
- **다음 릴리스 예고 (r188, 미배포)**: `AmbientLight`·`HemisphereLight`가 Standard/Physical 머티리얼에 스페큘러를 더하게 된다. 환경맵 + 보조광 구성이면 보조광 `intensity`를 낮춰야 할 수 있다. 버전을 고정해야 하는 이유이기도 하다.
- **OrbitControls**: 0.147 이후 사용법을 깨는 변경은 Migration Guide에 없다. r187 생성자는 `constructor( object, domElement = null )`, 키 입력은 여전히 `listenToKeyEvents()`로 켠다(r124부터). Pointer Events 사용(r120).
- **WebGL 1 (r163)**: `WebGLRenderer`가 WebGL 1을 더 이상 지원하지 않는다. WebGL 2 없는 기기는 아예 안 뜬다.
- **OBJLoader**: 0.147 이후 관련 변경 기록 없음.

## 3. 브라우저 지원

MDN browser-compat-data(https://github.com/mdn/browser-compat-data, `html/elements/script.json`) 기준.

| 기능 | Chrome | Firefox | Safari(iOS 동일) |
|---|---|---|---|
| `<script type="module">` | 61 | 60 | 10.1 |
| `<script type="importmap">` | 89 | 108 | 16.4 |
| import map `integrity` | 127 | 138 | 18 |
| import map 여러 개 | 133 | 150 | 18.4 |

MDN은 import map을 2023년 3월부터 "Baseline widely available"로 본다(https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script/type/importmap). 병목은 iOS 16.4 미만이다. 그보다 WebGL 2 요구(r163)가 실질 하한선이 된다. 0.147 UMD는 WebGL 1 폴백이 있어 아주 오래된 기기에선 오히려 유리하다.

## 4. iframe 안에서의 제약

- **모듈 스크립트는 CORS로 받는다.** "Unlike classic scripts, module scripts require the use of the CORS protocol for cross-origin fetching." (https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script). jsDelivr는 `Access-Control-Allow-Origin: *`를 보낸다(응답 헤더 직접 확인).
- **sandbox 속성**: 쇼핑몰이 `sandbox`를 붙이면 `allow-scripts`가 없으면 아무것도 안 돈다. `allow-same-origin`이 없으면 문서가 "항상 동일 출처 정책에 실패하는 특수 출처"가 된다(https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe). 이 경우 같은 폴더의 모듈 JS도 교차 출처 요청이 되어, 우리 서버가 CORS 헤더를 안 주면 모듈이 실패한다. 일반 `<script src>`(classic)는 CORS가 필요 없다. 단 OBJ를 `fetch`로 읽는 것은 어느 방식이든 CORS 헤더가 필요하다.
- **CSP**: iframe 안 문서에는 그 문서(우리 서버) 응답의 CSP가 적용된다. 쇼핑몰 쪽 CSP는 `frame-src`로 우리 도메인을 허용할지만 정한다. 우리 쪽에 엄격한 `script-src`를 걸면 인라인 import map도 인라인 스크립트라 nonce/hash가 필요하다(MDN 해당 페이지는 이를 직접 다루지 않음, 일반 CSP 규칙). 외부 CDN을 쓰면 `script-src`에 `cdn.jsdelivr.net`을 추가해야 한다.
- **오프라인/file://**: 공식 설치 문서는 로컬 서버를 요구한다. 모듈은 `file://`에서 로드되지 않는다(CORS). OBJ `fetch`도 `file://`에서는 막힌다. 따라서 미리보기에는 어느 방식이든 로컬 서버가 필요하다.
- **CDN 의존**: 공식 문서 표현대로 CDN이 내려가면 조절기도 멈춘다. 쇼핑몰 CSP나 사내망이 jsDelivr를 막는 경우도 있다. 파일 동봉이면 이 위험이 사라진다.

## 5. 크기 (직접 측정, gzip -9)

| 구성 | 원본 | gzip |
|---|---|---|
| 0.147 UMD: `three.min.js` + OrbitControls + RoomEnvironment + OBJLoader | 약 660 KB | 약 164 KB |
| r187 import map(jsDelivr 자동 min): `three.module.min.js` + `three.core.min.js` + 애드온 3개 | 약 883 KB | 약 211 KB |
| r187 동봉, 미니파이 안 함(패키지 그대로) | 약 2.2 MB | — |
| **r187 esbuild 번들(트리 셰이킹 + 미니파이)**: WebGLRenderer, PMREM, RoomEnvironment, OrbitControls, OBJLoader, MeshStandardMaterial 등 조절기 최소 구성 | **589 KB** | **147 KB** |

번들은 `esbuild app.js --bundle --minify --format=esm`로 만들었다. 트리 셰이킹 덕분에 0.147 UMD 전체보다 작다.

## 6. 선택지 비교

| 선택지 | 장점 | 단점 |
|---|---|---|
| A. 0.147 UMD 유지 (CDN) | 기존 프로토타입 그대로. classic 스크립트라 sandbox·CORS 문제 적음. WebGL 1 폴백 | 2022년 버전, 이후 수정·개선 없음. 색 공간·조명이 구식 API. 업그레이드 경로가 막혀 있음. CDN 의존 |
| B. 최신 ES 모듈 + import map + CDN | 공식 문서 방식. 빌드 없음 | CDN 의존, 파일 5개 이상 요청, 크기 최대(211 KB gz). jsDelivr min은 SRI 불가. sandbox(opaque origin)에서는 CORS 필수. 엄격 CSP에선 인라인 import map에 nonce 필요 |
| C. 최신 ES 모듈 + import map + 동봉 | CDN 의존 제거 | 미니파이를 직접 해야 함(패키지에 min 없음). 파일 수 많음. 모듈이라 sandbox 시 자기 서버 CORS 필요 |
| D. 최신 버전을 저장소에서 미리 번들해 단일 파일로 동봉 | 가장 작음(147 KB gz). 요청 1개. 외부 의존 0. 버전 고정. import map 불필요 → 인라인 스크립트 CSP 문제 없음. `--format=iife`로 뽑으면 classic 스크립트라 sandbox opaque origin에서도 CORS 없이 실행 | 저장소에 빌드 단계(esbuild 한 줄)가 생긴다. 업그레이드 때 재빌드·재검증 필요. 번들에 MIT 라이선스 주석 보존 필요 |

## 7. 권장: D (최신 three.js를 고정 버전으로 번들해 동봉)

- 이 저장소에서 r187(이후 정한 버전으로 고정)을 npm으로 받아, 조절기 코어 엔진 + three.js + OrbitControls + RoomEnvironment(+ 필요 시 OBJLoader 대신 자체 OBJ 파서)를 esbuild로 **단일 미니파이 파일**로 만든다. 이 파일이 스킬의 "고정 JS"다. 제품 폴더에는 그 파일을 복사만 한다. 에이전트는 빌드하지 않는다.
- 출력 형식은 **IIFE(classic script)** 를 권장한다. 남의 쇼핑몰이 iframe에 `sandbox="allow-scripts"`만 줘도 스크립트 로드에 CORS가 필요 없다. 모듈로 둬도 되지만 그러면 우리 서버에 CORS 헤더가 필요해진다.
- 페이지는 `<script src="configurator.js">` 한 줄이면 된다. import map도 외부 도메인도 없다.

치르는 비용:
- WebGL 2가 없는 기기에서는 동작하지 않는다(r163 이후). 0.147보다 하한선이 올라간다.
- 0.147 프로토타입의 조명 세기·색 설정을 r155+/r152+ 규칙에 맞춰 다시 조정해야 한다. RoomEnvironment 결과도 r183·r187에서 바뀌었으니 화면 확인이 필요하다.
- three.js를 올릴 때마다 저장소에서 재빌드하고 시각 확인을 해야 한다. 공식 권고대로 10 릴리스 단위로 올린다.
- OBJ `fetch`는 iframe이 sandbox(opaque origin)로 들어오면 여전히 CORS 헤더가 필요하다. 이건 로딩 방식과 무관한 호스팅 요구사항으로 따로 정리해야 한다.
- 미리보기에는 어떤 방식이든 로컬 HTTP 서버가 필요하다.
