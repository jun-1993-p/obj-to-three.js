# 17: `ott-attr-edit` 페이지

**What to build:** `ott-attr-edit` 스킬과 `attr-edit.html` 굽기. `config.json`과 `lib/model.js`를 한 HTML로 구워 더블클릭으로 열린다(서버·인터넷 불필요). B안 배치(위 3D 파츠 클릭 강조, 아래 서랍: 미정 카드 먼저, 전체 항목은 접어 둠). 미정은 주황, 사람이 정한 값은 초록 "내가 정함". 슬라이더 범위·간격 수정과 추가·삭제, 내부값은 글로 요청. "결과 복사" JSON은 바꾼 것만(`changes:[{path, op, value, answer?}]`, `base`는 구울 때 `config.json` 해시)이고 채팅에 붙여 넣으면 AI가 검사해 반영한다. 스펙 사용자 스토리 39~44. `format` 필드는 쓰지 않는다(스펙 열린 결정).

**Blocked by:** 09 three.js 번들과 뷰어 뼈대, 07 `spec` 명령

**설계 기록:** [수정 페이지의 모양과 결과 형식](../../obj-to-threejs-skills/issues/18-attr-edit-page.md). 전체 지도는 [map.md](../../obj-to-threejs-skills/map.md).

**Status:** ready-for-agent

- [ ] 구운 HTML이 `file://`에서 열려 3D와 미정 카드가 보인다(헤드리스 확인, 없으면 건너뜀).
- [ ] 결과 복사 JSON을 반영하면 답한 미정 경로만 `marks`에서 `open` → `user`로 바뀐다.
- [ ] `base` 해시가 현재 `config.json`과 다르면 AI가 알린다.
- [ ] 고친 뒤 `ott-spec`을, 구현한 뒤라면 `ott-build`를 다시 부르라는 안내가 나가고 자동 실행은 없다.
- [ ] 내부값(구간 좌표)은 직접 못 고치고 `request`로만 남는다.
