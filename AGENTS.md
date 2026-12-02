# AGENTS.md

## 이 저장소가 만드는 것

이 저장소는 **에이전트 스킬**을 만든다. 애플리케이션이 아니다.

스킬 하나에 들어갈 것:

- **가이드**: OBJ 하나로 three.js 사이즈 조절기를 만드는 방법
- **OBJ 파서**: 고정 코드
- **코어 엔진**: 고정 코드

`examples/`에는 OBJ 원본이 있고, `references/`에는 이미 만든 조절기와 인수인계 문서가 있다. 이 둘은 스킬이 배울 사례 자료이며, 스킬 본체는 아니다. 배경은 `references/인수인계md/`에 있다. 두 폴더는 로컬에만 두고 커밋하지 않는다(`.gitignore`).

공개 저장소다. 비밀 정보나 개인 경로를 커밋하지 않는다.

## 답변 방식

사용자에게는 한국어로 답하고, "~요"체를 쓴다. (예: "확인했어요", "이렇게 할게요")

## Agent skills

### Issue tracker

이슈는 `.scratch/<feature>/` 아래 로컬 마크다운 파일로 관리한다. See `docs/agents/issue-tracker.md`.

### Triage labels

기본 라벨 다섯 개(`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`)를 이슈 파일의 `Status:` 줄에 쓴다. See `docs/agents/triage-labels.md`.

### Domain docs

single-context: 루트에 `GLOSSARY.md` 하나, `docs/adr/` 하나. See `docs/agents/domain.md`.
