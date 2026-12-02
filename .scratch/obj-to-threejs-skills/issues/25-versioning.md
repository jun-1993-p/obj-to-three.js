# 설정 JSON과 고정 코드의 버전 관리

Type: grilling
Status: open

## Question

`core/`(고정 코드)가 갱신되면 이미 만든 프로젝트의 `config.json`·`ext/`·`screen/`은 어떻게 되는지 정한다. 이미 정한 것은 이어받고 남은 틈만 정한다.

- 이미 정함: 화면 약속 번호 안에서는 추가만 ([화면 파일과 고정 코드의 연결 약속](20-screen-contract.md)), 통로 `version`은 약속 번호와 따로·추가만 ([내보내기 통로 형식](10-export-channel.md)), `core/` 갱신은 다시 구현하기 전까지 `lib/`에 반영 안 됨 ([프로젝트 폴더 규약](05-project-layout.md))
- 정할 것: `config.json`에 형식 번호를 두는지, `core/`가 낡은 설정을 읽을 때 검사기가 어떻게 말하는지, 약속을 깨는 변경이 필요할 때의 절차, `ott-setup`이 `core/`를 갱신하는 방법
