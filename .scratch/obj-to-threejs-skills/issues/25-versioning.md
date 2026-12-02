# 설정 JSON과 고정 코드의 버전 관리

Type: grilling
Status: resolved

## Question

`core/`(고정 코드)가 갱신되면 이미 만든 프로젝트의 `config.json`·`ext/`·`screen/`은 어떻게 되는지 정한다. 이미 정한 것은 이어받고 남은 틈만 정한다.

- 이미 정함: 화면 약속 번호 안에서는 추가만 ([화면 파일과 고정 코드의 연결 약속](20-screen-contract.md)), 통로 `version`은 약속 번호와 따로·추가만 ([내보내기 통로 형식](10-export-channel.md)), `core/` 갱신은 다시 구현하기 전까지 `lib/`에 반영 안 됨 ([프로젝트 폴더 규약](05-project-layout.md))
- 정할 것: `config.json`에 형식 번호를 두는지, `core/`가 낡은 설정을 읽을 때 검사기가 어떻게 말하는지, 약속을 깨는 변경이 필요할 때의 절차, `ott-setup`이 `core/`를 갱신하는 방법

## Answer

- **형식 번호 없음**: `config.json`에 형식 번호를 새로 두지 않는다. 한 프로젝트에 OBJ 하나고 `lib/`가 자립이라 얻는 게 적다. 번호는 이미 정한 화면 약속 번호([화면 파일과 고정 코드의 연결 약속](20-screen-contract.md))와 통로 `version`([내보내기 통로 형식](10-export-channel.md))뿐이다.
- **`core/` 갱신은 내용 비교**: 버전 이름 없이 파일 해시로만 비교한다. 같으면 아무것도 안 한다. 다르면 `ott-setup`이 바뀐 파일 목록을 보여 주고 확인을 받은 뒤 `core/` 전체를 교체한다. 교체 직전의 옛 `core/`는 `core.bak/` 한 곳에만 두고 다음 갱신 때 덮어쓴다(수정 전/후 두 칸, 늘어나지 않음). `config.json`·`ext/`·`screen/`·`obj/`는 건드리지 않는다.
- **낡은 설정은 평소 검사로**: 별도 "낡은 설정" 오류는 없다. `check`가 모르는·빠진 필드를 기존 문장 형식(`[오류] /경로: 한국어 문장`)으로 알린다. 갱신 직후 `ott-setup`이 `check`를 한 번 돌려 결과를 그대로 보여 준다.
- **약속을 깨는 변경**: 자동 변환기(`migrate`)는 만들지 않는다. 갱신 직후 `check` 오류 → `ott-plan`이 사용자에게 물어 `config.json` 수정 → `ott-review`가 `ext/`·`screen/` 수정 순서다. 갱신하지 않고 옛 `core/`로 계속 써도 된다(`lib/`가 자립).
- **`lib/`가 낡았는지**: `ott-build`가 `lib/`에 그때의 `core/` 해시를 적어 두고, `check`가 지금 `core/` 해시와 다르면 "`ott-build`를 다시 실행하세요" 알림만 띄운다(막지 않음).
