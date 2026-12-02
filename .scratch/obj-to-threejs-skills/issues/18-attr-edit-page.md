# 수정 페이지의 모양과 결과 형식

Type: prototype
Status: resolved
Blocked by: 11

## Question

`ott-attr-edit`과 `ott-plan`의 질문 카드가 쓰는 HTML 페이지는 어떻게 생겼는가? 3D 화면과 항목 목록의 배치, 미정의 글자색, 슬라이더 추가·삭제와 자유 입력의 모양, 파일을 여는 방식(OBJ를 어떻게 싣는지), "결과 복사"가 담는 바뀐 값의 형식. 흐름은 [파츠 구분 단계의 방식](07-part-naming.md)에서 정했다.

## Answer

프로토타입 [attr-edit-page](../prototypes/attr-edit-page/index.html)의 **B안**으로 확정했다. 사용자가 직접 써 보고 골랐다.

- **배치**: 위쪽 3D, 아래쪽 서랍. 서랍에는 미정 카드만 먼저 보이고, 전체 항목(파츠 → 슬라이더 → 구현 명세 → 확인할 동작 → 자유 입력)은 "전체 항목 펼치기"로 접어 둔다. 3D는 드래그 회전·휠 확대·파츠 클릭 강조.
- **미정 표시**: 주황 글자·주황 테두리. 카드를 누르면 해당 파츠가 강조되고 치수선이 나온다(늘여 보는 미리보기는 없음). 사람이 정한 값은 초록 "내가 정함".
- **카드**: 후보 이름 버튼, 직접 입력, "그대로 둬"(`confirm`). 슬라이더는 범위·간격을 고치고 추가·삭제할 수 있다. 내부값(구간 좌표 등)은 직접 고치지 않고 글로 요청한다(`request`).
- **확인할 동작**: 전체 항목을 펼쳤을 때 함께 보여 준다(읽기 전용, 판정은 `ott-review`).
- **파일 여는 방식**: `ott-attr-edit`이 `config.json`과 `lib/model.js`(classic 스크립트, [ADR-0004](../../../docs/adr/0004-parsed-model-file.md))를 한 HTML(`attr-edit.html`)로 구워 만든다. 사용자는 더블클릭만 한다. 로컬 서버·인터넷 불필요.
- **결과 복사**: 바꾼 것만 담는 JSON `{ott:'attr-edit', format, product, base, changes:[{path, op, value, answer?}]}`. `op`는 `set`·`confirm`·`add`·`remove`·`request`. `base`는 구울 때의 `config.json` 해시로, 어긋나면 AI가 알린다. 답한 미정 경로만 `marks`에서 `open` → `user`로 바뀐다. 채팅에 붙여 넣으면 AI가 검사해 반영한다.
- 프로토타입의 3D는 상자 근사였다. 실제는 `lib/model.js`의 파싱 결과를 three.js로 그린다. 화면 세부와 `op`의 정확한 이름은 `to-spec`에서 확정한다.

## Comments

- [슬라이더 구성 단계의 방식](08-slider-setup.md): 바깥 범위는 이 페이지에서 고친다. 결과를 반영한 뒤에는 `ott-spec`을 부른다. 미정 카드는 파츠 강조와 치수선을 보여 주고, 늘여 보는 미리보기는 없다.

- [설정 JSON 형식](11-config-json.md): 고칠 대상은 `config.json`의 항목이고, 미정과 후보는 `marks`의 `open`·`options`, 사람이 답한 값은 `user`다.

- [구현 명세 체크리스트 형식](12-spec-checklist.md): 확인할 동작이 `config.json`에 들어간다. `ott-attr-edit` 화면에서 함께 보여 줄지 정한다.

- 프로토타입(사용자 반응 대기): [attr-edit-page](../prototypes/attr-edit-page/index.html) — 더블클릭, 인터넷 불필요. `?variant=A|B|C`(또는 ◀▶ 키)로 배치 비교. 지어낸 "벽 선반" 예시 사용, 3D는 상자 근사.
  - A: 왼쪽 3D + 오른쪽 전체 목록(파츠→슬라이더→명세→확인할 동작→자유 입력).
  - B: 위 3D + 아래 서랍에 미정 카드만 먼저, 전체는 접어 둠.
  - C: 왼쪽 3D 좁게 + 오른쪽 단계 탭(파츠/슬라이더/명세).
  - 공통: 미정은 주황 글자·테두리, 사람이 정한 값은 초록 "내가 정함", 슬라이더 추가·삭제, 자유 입력은 `request`로 글 그대로 담음, "결과 복사"는 `{ott:'attr-edit', changes:[{path, op:set|confirm|add|remove|request, value}]}`.
  - 파일 여는 방식 제안: `ott-attr-edit`이 `config.json`과 `lib/model.js`(classic)를 한 HTML로 구워 `attr-edit.html`을 만듦. 사용자는 더블클릭만.
