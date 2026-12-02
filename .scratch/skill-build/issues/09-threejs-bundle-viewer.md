# 09: three.js 번들과 뷰어 뼈대

**What to build:** r187 three.js를 esbuild로 단일 미니파이 IIFE 한 파일로 번들하는 빌드(이 저장소의 빌드 단계, 사용자 프로젝트에는 번들 결과만 설치)와 `lib/` 조립(번들, 엔진, `lib/model.js`, `ext/`·`screen/` 복사, 만들 때의 `core/` 해시 기록, `model.js` 5MB 초과 알림). `file://`로 연 `lib/`에서 `model.js`의 파싱 결과가 3D로 그려지고 시점 조작이 되며 슬라이더 값에 따라 변형된다. 스펙의 "실행 환경 / 모델과 OBJ" 결정, ADR-0004. 스펙 사용자 스토리 53~55.

**Blocked by:** 03 구간과 슬라이더 풀이

**Status:** ready-for-agent

- [ ] 번들 한 파일이 CDN 없이 `file://`과 `allow-same-origin` 없는 sandbox iframe에서 모두 열린다.
- [ ] `model.js`는 `window.OTT_MODEL`을 설정하는 classic 스크립트이고 좌표가 소수 둘째 자리로 반올림되며 파서 버전이 적힌다.
- [ ] `lib/`만 복사해 다른 곳에서 열어도 동작하고 Node 스크립트는 `lib/`에 없다.
- [ ] `lib/`에 기록된 `core/` 해시와 현재 `core/`가 다르면 `check`가 "다시 구현하세요" 알림만 낸다.
- [ ] OBJ 해시가 `config.json`과 다르면 조립을 멈추고 `ott-setup`을 안내한다.
- [ ] 헤드리스 브라우저가 있을 때 첫 화면 스크린샷이 비어 있지 않음을 확인하는 시험(없으면 건너뜀)이 있다.
- [ ] 조명·색이 r187 기준으로 재조정되고 WebGL 2 없는 환경은 지원하지 않는다는 점이 문서에 적힌다.
