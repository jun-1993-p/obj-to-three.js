# 07: `spec` 명령

**What to build:** `node core/ott.mjs spec`이 `config.json`에서 `spec.md`의 값이 있는 부분(파츠 표, 슬라이더 표, 작업 목록, 맨 끝 설정 블록)을 만들어 AI가 쓴 설명 문장과 합친다. 구성 순서와 작업 목록 순서는 [구현 명세 체크리스트 형식](../../obj-to-threejs-skills/issues/12-spec-checklist.md)과 [`ott-build`가 남기던 기록의 자리](../../obj-to-threejs-skills/issues/23-build-records.md)를 따른다. 체크와 `(멈춤|리뷰 실패|확인 못 함|어긋남: 이유)` 표시의 읽기·쓰기 규칙도 포함한다. 스펙 사용자 스토리 45, 46, 51, 52.

**Blocked by:** 01 파서와 설정 검사 뼈대

**Status:** ready-for-agent

- [ ] 정상 `config.json`에서 만든 `spec.md`의 표와 설정 블록이 설정과 정확히 일치한다(시험).
- [ ] 작업 목록은 구간·파츠 → 슬라이더(하나당 한 항목) → 따라 바뀌는 치수·부착 관계 → 확장(필요할 때만) → 마감·화면 → 검사기 통과와 `lib/` 순서다.
- [ ] 항목은 끝난 상태로 적히고 구현 방법은 적히지 않는다.
- [ ] 다시 쓰면 체크가 전부 비워진다.
- [ ] 설정 블록과 `config.json`이 다르면 어긋남을 알리는 판정을 낼 수 있다(덮어쓰기는 `ott-build`가 한다).
