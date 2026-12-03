# 12: 통로와 시작값

**What to build:** `parent.postMessage` 통로. `ready`(한 번), `change`(조작 끝, 되돌리기·다시 하기·마감 변경, 드래그 중 제외), `share`, `submit`(payload 동일), payload는 `itemId`·`unit`·`values`·`finish`·`size`, 통로 `version` 정수. 시작값은 주소 `#values=…&finish=…`로만 받고 한계 밖은 가까운 한계로 맞추며 모르는 id는 무시. 보낼 곳은 `origin=`이고 없으면 보내지 않고 조절기 안 안내와 콘솔 경고. 단독으로 열면(`parent === window`) 자기 창에 보냄. 밝게·어둡게와 강조색은 주소 인자. [내보내기 통로 형식](../../obj-to-threejs-skills/issues/10-export-channel.md). 스펙 사용자 스토리 88~92.

**Blocked by:** 10 `ott` 연결 약속과 기본 레이아웃

**Status:** resolved

- [x] 네 이벤트가 정해진 시점에 정해진 모양으로 나간다(헤드리스 브라우저 시험, 없으면 건너뜀). — `tests/channel.test.mjs`
- [x] `origin=`이 없으면 어떤 메시지도 나가지 않고 안내가 보인다.
- [x] 단독으로 열면 자기 창에 같은 메시지가 오고 경고는 없다.
- [x] `#values`의 한계 밖 값과 모르는 id가 정해진 대로 처리된다.
- [x] 열린 뒤 부모가 보낸 메시지는 받지 않는다.
- [x] 통로 `version`은 연결 약속 번호와 따로 센다.

## 구현 메모

- 형식 문서: `docs/channel.md`(메시지, payload, 받는 쪽이 다시 검증할 것, 주소 인자, 보낼 곳, 번호 규칙). 고정 코드는 `core/viewer.js`(`OTT.channel = 1`, 연결 약속 번호와 따로).
- 주소 인자는 모두 `#` 뒤에서만 읽는다: `origin`, `values`(출력 `values`와 같은 JSON, URL 인코딩), `finish`, `theme`(`light`|`dark`), `accent`(`#rgb`|`#rrggbb`, `#` 생략 가능). 테마·강조색은 `viewer.js`를 읽을 때 바로 걸어 화면 스크립트가 처음부터 본다.
- 시작값은 슬라이더 순서대로 그때의 한계로 맞추고 끝에 한 번 더 모두 맞춘다. 시작값이 되돌리기 기록의 처음이다(되돌려도 원본 치수로 가지 않는다).
- `origin`은 origin 하나만 받는다(경로가 붙거나 `*`면 없는 것과 같이 안내). 안내는 `.ott-notice[data-ott-hint]`(약속 1에 더함), 기본 레이아웃은 위 가운데에 덮지 않게 둔다.
- 단독으로 열면 `'/'`로 자기 창에 보낸다. file://에서도 닿는 것을 시험으로 확인했다.
- `state()`의 `unit`·`size`·`item.id`는 payload와 같은 함수에서 만든다.
- 브라우저 프로브(`runProbe`)를 `tests/helpers.mjs`로 옮기고 iframe·단독·로컬 http 세 방식을 받게 했다. 고정 코드보다 먼저 읽히는 `probe-early.js`가 자기 창 메시지와 `console.warn`을 모은다.

## 남긴 것

- 화면에서 공유·보내기를 눌러도 보냈다는 표시는 없다(고객에게 무엇을 보일지는 받는 쪽 몫으로 둠).
- 받는 쪽 예시 스크립트와 `origin=`을 채운 iframe 코드는 20(`ott-embed`) 몫이다.
- `review`가 통로 메시지를 받아 보는 것은 13 몫이다.
