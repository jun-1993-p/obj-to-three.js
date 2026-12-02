# three.js 불러오는 방식 조사

Type: research
Status: resolved

## Question

조절기의 고정 코드가 three.js를 어떻게 불러와야 하는가? 사례는 0.147 UMD(`examples/js`가 있는 마지막 계열)를 jsDelivr에서 받았다. 최신 three.js의 ES 모듈 + importmap, CDN 의존 vs 파일 동봉, iframe 안에서의 제약(CSP, 오프라인)을 비교해 선택지와 근거를 정리한다.

## Answer

상세: 브랜치 `research/threejs-loading`의 `research/threejs-loading.md`.

- 최신은 r187(0.187.0). `examples/js`는 r148에서, UMD `build/three.min.js`는 r161에서 지워졌다. 0.147 UMD를 계속 쓰면 낡은 버전에 묶인다.
- 0.147 이후 깨지는 변경: `outputEncoding` → `outputColorSpace`(r152), 조명 단위 변경(r155, 기존 조명 세기 재조정 필요), RoomEnvironment 결과 변경(r183, r187), WebGL 1 지원 중단(r163). OrbitControls는 그대로. r188에서 Ambient/Hemisphere 광원이 바뀔 예정이라 버전 고정이 필요하다.
- importmap: Chrome 89, Firefox 108, Safari 16.4부터. 실제 하한은 WebGL 2.
- iframe 제약: 쇼핑몰이 `sandbox`에 `allow-same-origin` 없이 넣으면 모듈 스크립트도 CORS 헤더가 있어야 뜬다. classic 스크립트는 CORS가 필요 없다. OBJ `fetch`는 어느 방식이든 CORS가 필요하다.
- 크기(gzip): 0.147 UMD 세트 약 164KB, r187 CDN importmap 약 211KB, r187 esbuild 최소 번들 147KB.
- 권장: 최신 three.js를 버전 고정하고, 이 저장소에서 esbuild로 단일 미니파이 IIFE 파일 하나로 번들해 스킬에 동봉한다. AI는 빌드 없이 복사만 한다. CDN 불필요, 가장 작음, CSP·sandbox 문제 없음.
- 비용: WebGL 2 없는 기기 미지원, 조명·색 재조정, 저장소에 빌드 단계, three.js 갱신마다 재빌드와 화면 확인.
- 남은 문제: OBJ를 `fetch`로 읽으면 CORS가 필요하다 → [OBJ를 결과물에 싣는 방식](16-obj-delivery.md)
