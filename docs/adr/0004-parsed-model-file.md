# 조절기는 OBJ를 읽지 않고 파싱 결과를 스크립트로 싣는다

`ott-build`가 OBJ를 파싱해 파츠별 꼭짓점과 면 인덱스를 `lib/model.js`(classic 스크립트)로 쓰고, 조절기는 `<script src>`로 불러온다. 그래서 `fetch`와 CORS가 필요 없고, 서버 없이 `file://`과 `allow-same-origin` 없는 sandbox에서도 열린다. 예시 OBJ에서 크기도 5~7배 작다(581KB → 101KB). 그 대신 파서를 고쳐도 다시 빌드하기 전에는 `lib/`에 반영되지 않고, 사람이 형상을 직접 읽기 어렵다. 파서 버전을 `model.js`에 적고 해시 검사로 어긋남을 잡는다.

## Considered Options

- 같은 폴더의 `.obj`를 `fetch`: 사례가 쓰던 방식이지만 sandbox·다른 출처에서 CORS 헤더가 필요하고 로컬 미리보기에도 서버가 필요하다.
- OBJ 원문을 JS 문자열로 담아 브라우저에서 파싱: 서버는 필요 없고 파서 수정이 바로 반영되지만, 파일이 5~7배 크고 파서가 Node와 브라우저 두 곳에서 돌아 결과가 같다는 보장이 따로 필요하다. 보류하며 비교 자료를 `.scratch/obj-to-threejs-skills/research/obj-delivery.md`에 남겼다.
