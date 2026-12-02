# OBJ를 결과물에 싣는 방식

Type: grilling
Status: open

## Question

조절기가 OBJ 형상을 어떻게 받는가? 사례처럼 같은 폴더의 `.obj`를 `fetch`로 읽으면, iframe `sandbox`나 다른 출처 호스팅에서 CORS 헤더가 필요하고 로컬 미리보기에도 서버가 필요하다. 대안: OBJ를 JS 파일(classic 스크립트)로 변환해 동봉, 페이지에 인라인, 압축 형식으로 변환. 파일 크기(수백 KB~MB)와 상품 교체 편의도 함께 따진다.
