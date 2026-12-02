# OBJ를 결과물에 싣는 방식

Type: grilling
Status: resolved

## Question

조절기가 OBJ 형상을 어떻게 받는가? 사례처럼 같은 폴더의 `.obj`를 `fetch`로 읽으면, iframe `sandbox`나 다른 출처 호스팅에서 CORS 헤더가 필요하고 로컬 미리보기에도 서버가 필요하다. 대안: OBJ를 JS 파일(classic 스크립트)로 변환해 동봉, 페이지에 인라인, 압축 형식으로 변환. 파일 크기(수백 KB~MB)와 상품 교체 편의도 함께 따진다.

## Answer

조절기는 OBJ를 `fetch`하지 않는다. `ott-build`가 OBJ를 파싱해 **모델 파일**(`lib/model.js`)로 써 두고, 조절기는 `<script src>`로 불러온다. 서버·CORS 없이 `file://`과 `allow-same-origin` 없는 sandbox에서도 열린다.

- **형식**: classic 스크립트, `window.OTT_MODEL = {...}`. 파츠 이름별 꼭짓점 배열과 면 인덱스(삼각형)를 담는다. OBJ 원문은 `lib/`에 싣지 않고, 원본은 `obj/`에 그대로 둔다.
- **방법 A 채택, B(OBJ 원문을 담아 브라우저에서 파싱)는 보류**: 예시 OBJ 세 개에서 A가 5~7배 작다(Ostrich 581KB → 101KB). B로 바꿀 가능성을 열어 두려고 비교 자료와 측정 스크립트를 남긴다 → [비교 자료](../research/obj-delivery.md).
- **인코딩**: 좌표를 소수 둘째 자리로 반올림한 일반 JSON 배열. 압축·바이너리는 쓰지 않는다.
- **크기**: `ott-build`는 `model.js`가 5MB를 넘으면 알림만 낸다(임시 기준, 꼭짓점당 약 45바이트 어림). 큰 OBJ 성능은 지도의 "Not yet specified"에 남는다.
- **파서 버전**: `model.js`에 파서 버전을 적는다. 파서를 고치면 리뷰의 해시 검사가 옛 `model.js`를 잡아낸다.
- **OBJ가 바뀔 때**: `ott-setup`을 다시 하면 기존 `config.json`·`spec.md`·`lib/` 등이 지워진다고 경고하고, 동의하면 새로 시작하며, 거절하면 아무것도 건드리지 않는다. `ott-setup`을 안 거치고 `ott-build`만 돌리면, 시작할 때 OBJ 해시가 `config.json`에 적힌 것과 다르면 멈추고 `ott-setup`부터 하라고 안내한다. 리뷰의 해시 검사는 그대로 두어 이중으로 막는다.
- 상품 교체는 새 프로젝트에서 한다([프로젝트 폴더 규약](05-project-layout.md)). `model.js`는 빌드 결과일 뿐 손으로 고치지 않는다.
- 근거 기록: [ADR-0004](../../../docs/adr/0004-parsed-model-file.md).

## Comments

- [three.js 불러오는 방식 조사](03-threejs-loading.md)의 남은 문제(OBJ `fetch`의 CORS)는 이 답으로 닫힌다.
