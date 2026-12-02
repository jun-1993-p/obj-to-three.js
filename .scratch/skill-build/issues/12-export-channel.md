# 12: 통로와 시작값

**What to build:** `parent.postMessage` 통로. `ready`(한 번), `change`(조작 끝, 되돌리기·다시 하기·마감 변경, 드래그 중 제외), `share`, `submit`(payload 동일), payload는 `itemId`·`unit`·`values`·`finish`·`size`, 통로 `version` 정수. 시작값은 주소 `#values=…&finish=…`로만 받고 한계 밖은 가까운 한계로 맞추며 모르는 id는 무시. 보낼 곳은 `origin=`이고 없으면 보내지 않고 조절기 안 안내와 콘솔 경고. 단독으로 열면(`parent === window`) 자기 창에 보냄. 밝게·어둡게와 강조색은 주소 인자. [내보내기 통로 형식](../../obj-to-threejs-skills/issues/10-export-channel.md). 스펙 사용자 스토리 88~92.

**Blocked by:** 10 `ott` 연결 약속과 기본 레이아웃

**Status:** ready-for-agent

- [ ] 네 이벤트가 정해진 시점에 정해진 모양으로 나간다(헤드리스 브라우저 시험, 없으면 건너뜀).
- [ ] `origin=`이 없으면 어떤 메시지도 나가지 않고 안내가 보인다.
- [ ] 단독으로 열면 자기 창에 같은 메시지가 오고 경고는 없다.
- [ ] `#values`의 한계 밖 값과 모르는 id가 정해진 대로 처리된다.
- [ ] 열린 뒤 부모가 보낸 메시지는 받지 않는다.
- [ ] 통로 `version`은 연결 약속 번호와 따로 센다.
