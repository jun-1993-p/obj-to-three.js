# Agent Skills 표준 형식 조사

Type: research
Status: resolved

## Question

Agent Skills 표준(`SKILL.md` 폴더)의 규칙은 무엇인가? frontmatter 필드, 이름·설명 제약, 스크립트·참고 파일을 묶는 방법, 스킬끼리 부르는 방법. Claude Code·Codex·Cursor 등에서 어디까지 호환되고, 자동 발동이 안 되는 AI에서는 어떻게 쓰게 해야 하는가?

## Answer

상세: 브랜치 `research/agent-skills-format`의 `research/agent-skills-format.md`.

- 필수 frontmatter는 `name`(1~64자, 소문자·숫자·하이픈, 폴더 이름과 같아야 함)과 `description`(1024자 이하, 무엇을 하는지와 언제 쓰는지)뿐이다. 자동 발동은 `description`으로만 결정된다.
- 선택 필드는 `license`, `compatibility`, `metadata`, `allowed-tools`. Claude Code 전용 필드나 `${CLAUDE_SKILL_DIR}` 같은 치환은 쓰지 않는다.
- 고정 코드는 `scripts/`·`assets/`, 스키마는 `references/`에 둔다. 스킬 루트 기준 상대 경로, 한 단계 깊이까지만 참조한다. "계획 파일 → 검증 스크립트 → 실행" 패턴이 공식 권장이다.
- 스킬끼리 부르는 표준은 없다. 본문에 다음 스킬 이름을 적는 방식만 통할 것으로 추정한다(미검증). 여러 스킬이 쓰는 고정 코드는 한 스킬에 모으거나 복사한다.
- 설치 위치가 도구마다 다르다: Codex `.agents/skills/`, Claude Code `.claude/skills/`, Cursor·Copilot은 둘 다. Windows에서는 복사가 안전하다.
- 자동 발동이 안 되는 AI에는 `AGENTS.md`에 스킬 목록(이름·설명·경로)과 "먼저 `SKILL.md`를 읽어라"를 적는다.
- 미확인: Claude Code의 `.agents/skills/` 지원 여부, Cursor의 선택 필드 처리, Copilot 세부, `skills-ref validate` 실행.
