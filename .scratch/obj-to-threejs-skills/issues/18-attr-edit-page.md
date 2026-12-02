# 수정 페이지의 모양과 결과 형식

Type: prototype
Status: open
Blocked by: 11

## Question

`ott-attr-edit`과 `ott-plan`의 질문 카드가 쓰는 HTML 페이지는 어떻게 생겼는가? 3D 화면과 항목 목록의 배치, 미정의 글자색, 슬라이더 추가·삭제와 자유 입력의 모양, 파일을 여는 방식(OBJ를 어떻게 싣는지), "결과 복사"가 담는 바뀐 값의 형식. 흐름은 [파츠 구분 단계의 방식](07-part-naming.md)에서 정했다.

## Comments

- [슬라이더 구성 단계의 방식](08-slider-setup.md): 바깥 범위는 이 페이지에서 고친다. 결과를 반영한 뒤에는 `ott-spec`을 부른다. 미정 카드는 파츠 강조와 치수선을 보여 주고, 늘여 보는 미리보기는 없다.

- [설정 JSON 형식](11-config-json.md): 고칠 대상은 `config.json`의 항목이고, 미정과 후보는 `marks`의 `open`·`options`, 사람이 답한 값은 `user`다.

- [구현 명세 체크리스트 형식](12-spec-checklist.md): 확인할 동작이 `config.json`에 들어간다. `ott-attr-edit` 화면에서 함께 보여 줄지 정한다.
