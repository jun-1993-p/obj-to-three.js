# Agent Skills 표준 형식 조사

조사일: 2026-11-27. 1차 출처(agentskills.io 명세, Anthropic·OpenAI·Cursor·GitHub 공식 문서)만 근거로 삼았다. 각 항목 끝 괄호에 출처 번호를 단다. 출처 목록은 문서 맨 아래에 있다.

## 1. 결론 요약

- 스킬은 `SKILL.md` 하나가 들어 있는 폴더다. 필수 frontmatter는 `name`, `description` 두 개뿐이다. [1]
- 묶음 파일은 `scripts/`, `references/`, `assets/` 관례를 따르고, `SKILL.md`에서 **스킬 루트 기준 상대 경로**로 한 단계 깊이까지만 가리킨다. [1][6]
- 스킬끼리 부르는 표준 메커니즘은 **없다**. 명세에 해당 항목이 없고, Codex 문서도 언급하지 않는다. 본문에 다른 스킬 이름을 적어 모델이 그 스킬을 불러오게 하는 방식이 현실적인 유일한 공통 분모다(추론, 아래 5절).
- 호환성: 표준 6개 필드(`name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`)만 쓰면 Claude Code·claude.ai·Codex·Cursor·Copilot 어디서든 읽힌다. Claude Code 전용 필드는 claude.ai/Skills API 업로드 시 **오류**를 낸다. [2]
- 설치 위치가 도구마다 다르다. Codex는 `.agents/skills/`, Claude Code는 `.claude/skills/`, Cursor·Copilot은 둘 다 읽는다. [3][4][5][8]
- 자동 발동이 없는 AI에는 "스킬 목록 + `SKILL.md`를 읽으라는 지시"를 프롬프트나 `AGENTS.md`에 직접 넣는 방식이 명세 쪽 구현 가이드가 권하는 방식이다. [7]

## 2. 폴더 구조와 frontmatter (표준)

```
skill-name/
├── SKILL.md          # 필수: frontmatter + 지시문
├── scripts/          # 선택: 실행 코드
├── references/       # 선택: 필요할 때 읽는 문서
├── assets/           # 선택: 템플릿, 이미지, 스키마 등
└── ...               # 그 밖의 파일도 허용
```
[1]

| 필드 | 필수 | 제약 |
| - | - | - |
| `name` | 예 | 1~64자. 소문자 `a-z`, 숫자, 하이픈만. 하이픈으로 시작·끝 불가, `--` 불가. **부모 폴더 이름과 같아야 함** |
| `description` | 예 | 1~1024자. 무엇을 하는지 + 언제 쓰는지. 작업을 알아볼 키워드 포함 권장 |
| `license` | 아니오 | 라이선스 이름 또는 동봉 파일 이름 |
| `compatibility` | 아니오 | 1~500자. 환경 요구사항(대상 제품, 시스템 패키지, 네트워크 등). 대부분 불필요 |
| `metadata` | 아니오 | 문자열→문자열 맵. 클라이언트별 추가 속성 |
| `allowed-tools` | 아니오 | 공백 구분 사전 승인 도구 목록. 실험적, 지원 여부 구현마다 다름 |

[1]

Anthropic 쪽 추가 제약: `name`·`description`에 XML 태그 금지, `name`에 예약어 `anthropic`, `claude` 금지. [6][9] Claude Code는 이름에 `<`, `>`, 제어문자, 연속 공백 등을 거부한다. [2]

본문 형식은 자유. 권장: 단계별 지시, 입출력 예시, 엣지 케이스. 본문 500줄 이하, 약 5000토큰 이하. [1][6]

검증 도구: `skills-ref validate ./my-skill` (https://github.com/agentskills/agentskills/tree/main/skills-ref). [1] 이번 조사에서 직접 실행해 보지는 않았다.

## 3. 점진적 공개(progressive disclosure)

1. 메타데이터(`name` + `description`, 스킬당 약 50~100토큰): 세션 시작 시 모든 스킬분이 로드됨
2. 지시문(`SKILL.md` 본문): 스킬이 발동될 때 로드
3. 리소스(`scripts/`, `references/`, `assets/`): 지시문이 가리킬 때만 로드. 스크립트는 실행되고 **출력만** 컨텍스트에 들어감

[1][7][9]

시사점: 발동 여부는 오직 `description`으로 결정된다. 고정 코드(파서·엔진·뷰어)는 스크립트·자산으로 두면 컨텍스트 비용이 없다.

`description` 길이 예산:
- Claude Code: `description` + `when_to_use` 합산 1,536자에서 잘림. 전체 목록 예산은 컨텍스트의 1%, 넘치면 덜 쓰는 스킬부터 설명이 빠짐. [2]
- Codex: 초기 스킬 목록이 컨텍스트의 2%(모르면 8,000자) 이내. 넘치면 설명을 줄이고 일부 스킬을 뺌. [3]
- 공통 권장: 핵심 용도와 트리거 단어를 앞에 둔다. 3인칭으로 쓴다. [3][6]

## 4. 스크립트·참고 파일 묶기

- `SKILL.md`에서 스킬 루트 기준 상대 경로로 가리킨다(`scripts/extract.py`, `references/REFERENCE.md`). `references/*.md` 안의 코드 블록 경로도 스킬 루트 기준. [1][8]
- 참조는 `SKILL.md`에서 **한 단계 깊이**로만. 중첩 참조는 모델이 `head` 등으로 일부만 읽을 위험. 100줄 넘는 참고 파일은 맨 위에 목차. [1][6]
- 경로는 슬래시(`/`)만. 역슬래시 금지. [6]
- "실행하라"인지 "참고로 읽으라"인지 문장에서 분명히 구분. [6]
- 스크립트 설계: 대화형 입력 금지(필수), `--help` 제공, 구체적 오류 메시지, stdout에는 JSON 등 구조화 데이터·stderr에는 진단, 의미 있는 종료 코드, 멱등성, 출력 크기 제한. [8]
- 의존성: 스크립트 안에 인라인 선언(Python PEP 723 + `uv run`, Deno `npm:` import 등) 또는 버전 고정한 `npx pkg@ver`. 요구 런타임은 `compatibility`에 적는다. [8]
- 검증 루프 패턴: 계획 파일 작성 → 스크립트로 검증 → 실행 → 확인. 대량·고위험 작업에 권장. [6]
  - 이 프로젝트에 그대로 대응: AI가 쓰는 제품별 config JSON을 `scripts/validate-config`로 검증하게 하면 된다.
- 스킬 폴더 안 파일은 Claude Code에서 `${CLAUDE_SKILL_DIR}`로 절대 경로를 얻을 수 있다(Claude Code 전용). [2]
- 실행 환경 차이: Claude API 컨테이너는 네트워크·런타임 패키지 설치 불가, claude.ai는 설정에 따라 다름, Claude Code는 사용자 PC와 동일. [9] → 고정 코드는 외부 다운로드 없이 동작해야 이식성이 높다.

## 5. 스킬끼리 부르기

- 명세(agentskills.io)에 스킬 간 호출·의존 선언 필드가 **없다**. [1]
- Codex 문서는 스킬이 다른 스킬을 부를 수 있는지 언급하지 않는다. [3]
- Cursor 문서도 언급 없음. [4]
- Claude Code: 모델이 Skill 도구로 스킬을 직접 불러올 수 있고(권한 규칙 `Skill(name)`로 제어), 서브에이전트가 `skills` 목록으로 스킬을 미리 로드할 수 있으며, `context: fork`로 스킬을 서브에이전트에서 돌릴 수 있다. 모두 Claude Code 전용. [2]
- 명세 구현 가이드는 클라이언트가 `activate_skill` 같은 도구나 파일 읽기로 발동을 처리한다고 설명한다. 즉 모델이 카탈로그에 있는 다른 스킬 이름을 보고 스스로 불러오는 구조다. [7]

실무 결론(추론, 공식 문서에 명시되지 않음):
- 본문에 "다음 단계는 `xxx` 스킬을 사용한다"처럼 이름을 적어 두는 것이 도구 중립적인 방법이다. 대상 스킬이 같은 위치에 설치돼 카탈로그에 올라 있어야 한다.
- `../other-skill/SKILL.md` 같은 형제 폴더 상대 경로 참조는 명세의 "스킬 루트 기준·한 단계" 권장에서 벗어나고, 도구마다 설치 위치가 달라질 수 있어 검증되지 않은 방식이다.
- 공유 코드(OBJ 파서 등)를 여러 스킬이 같이 써야 하면, 스킬 간 호출에 기대기보다 각 스킬에 복사해 넣거나 스킬 수를 줄여 한 스킬 안 `scripts/`·`assets/`로 두는 편이 안전하다.

## 6. 도구별 호환 범위

| | Claude Code | Codex | Cursor | GitHub Copilot |
| - | - | - | - | - |
| 프로젝트 경로 | `.claude/skills/` (하위 폴더의 `.claude/skills/`도) | 현재 폴더~repo 루트의 각 `.agents/skills/` | `.agents/skills/`, `.cursor/skills/` + 호환용 `.claude/skills/`, `.codex/skills/` | `.github/skills/`, `.claude/skills/`, `.agents/skills/` |
| 사용자 경로 | `~/.claude/skills/` | `~/.agents/skills/` | `~/.agents/skills/`, `~/.cursor/skills/`, `~/.claude/skills/`, `~/.codex/skills/` | `~/.copilot/skills/`, `~/.agents/skills/` |
| 수동 호출 | `/skill-name` | `/skills` 또는 `$` | 채팅에서 `/` | 문서에 명시 없음 |
| 자동 발동 | 기본 켜짐. `disable-model-invocation: true`로 끔 | 기본 켜짐. `agents/openai.yaml`의 `policy.allow_implicit_invocation: false`로 끔 | 기본 켜짐. `disable-model-invocation: true`로 끔 | 관련 있을 때 로드 |
| 전용 추가 기능 | `when_to_use`, `argument-hint`, `arguments`, `context: fork`, `agent`, `model`, `hooks`, `paths`, `$ARGUMENTS`, `${CLAUDE_SKILL_DIR}`, `` !`cmd` `` 동적 주입 등 | `agents/openai.yaml`(UI 표시, 암묵 호출 정책, MCP 의존성) | `paths`, `icon`, `color` | 문서에 명시 없음 |
| 출처 | [2] | [3] | [4] | [5] |

주의점:
- Claude Code 공식 문서에는 `.agents/skills/` 스캔 언급이 없다. GitHub에 `.agents/skills/` 지원 요청 이슈가 열려 있다(https://github.com/anthropics/claude-code/issues/31005 등, 2차 정보). 2026-11-27 기준 지원 여부는 확인하지 못했다. [2]
- Codex 문서에는 `.claude/skills/` 스캔 언급이 없다. [3]
- 따라서 Claude Code와 Codex를 같이 지원하려면 `.agents/skills/`와 `.claude/skills/` 양쪽에 두어야 한다. Codex는 심볼릭 링크 폴더를 따라간다. [3] Windows에서 심볼릭 링크는 권한·git 설정(`core.symlinks`)에 따라 깨질 수 있으니 복사가 더 안전하다(일반 지식, 이번에 검증하지 않음).
- Claude Code 전용 필드는 Claude Code에서는 무시되지 않고 쓰이지만, claude.ai 업로드·Skills API·`package_skill.py` 패키징에서는 `Unexpected key(s) in SKILL.md frontmatter` 오류로 **실패**한다. Claude Code는 모르는 필드를 조용히 무시한다. [2]
- Cursor 문서는 `license`, `compatibility` 필드를 언급하지 않는다. 무시되는지 오류인지 확인하지 못했다. [4]
- 같은 `name` 충돌: Codex는 병합하지 않고 둘 다 보여 준다. [3] Claude Code는 enterprise > personal > project 순 우선. [2] 명세 가이드는 project가 user를 이긴다고 권한다. [7]
- 스킬은 표면 간 동기화되지 않는다. claude.ai, API, Claude Code에 각각 올려야 한다. [9]
- claude.ai 커스텀 스킬은 zip 업로드, 코드 실행이 켜진 유료 플랜에서만 가능. [9]
- agentskills.io의 클라이언트 목록 페이지(https://agentskills.io/clients)는 JS 렌더링이라 내용을 읽지 못했다.

## 7. 자동 발동이 안 되는 AI에서 쓰게 하기

명세 구현 가이드 [7]가 설명하는 클라이언트 쪽 동작을 사람이(또는 `AGENTS.md`가) 대신 해 주면 된다.

1. **카탈로그 주입**: 스킬 이름·설명·`SKILL.md` 위치를 시스템 프롬프트나 대화 앞부분에 넣는다. 형식은 XML·JSON·목록 무엇이든 된다. [7]
2. **행동 지시**: 가이드가 제시한 문구 취지 그대로 — "작업이 스킬 설명과 맞으면 해당 `SKILL.md`를 먼저 읽고 따르라. 상대 경로는 `SKILL.md`가 있는 폴더 기준으로 풀어라." [7]
3. **파일 접근이 없는 AI**(일반 채팅): 사용자가 `SKILL.md` 본문을 붙여 넣고, 필요한 참고 파일도 직접 붙인다. 스크립트는 AI가 실행할 수 없으므로 사용자가 돌리거나, 결과물을 AI 없이도 쓸 수 있게 해야 한다. [7]의 "파일을 읽을 수 없으면 전용 도구나 프롬프트 주입으로 내용을 제공" 원칙의 수동 버전이다.
4. **`AGENTS.md` 활용**: `AGENTS.md`는 필수 필드 없는 일반 마크다운이고 Codex·Cursor·Copilot·Gemini CLI 등 다수 도구가 읽는다. [10] Claude Code는 목록에 없지만 이 저장소는 `CLAUDE.md`가 `@AGENTS.md`로 가져온다. 여기에 스킬 목록과 "작업 시작 전 해당 `SKILL.md`를 읽어라"를 적어 두면 스킬을 모르는 에이전트도 같은 흐름을 탄다(추론).
5. 수동 호출 경로를 알려 둔다: Claude Code `/name`, Codex `$name`·`/skills`, Cursor `/`. [2][3][4]

이 방식이 통하려면 스킬이 **도구 중립적이어야** 한다:
- 본문에 Claude Code 전용 치환(`$ARGUMENTS`, `${CLAUDE_SKILL_DIR}`, `` !`cmd` ``)을 쓰지 않는다. 다른 도구에서는 문자 그대로 남는다(추론, [2]가 Claude Code 전용 기능이라 밝힘).
- 경로는 스킬 루트 기준 상대 경로로 쓴다. [1][8]
- 발동 조건과 첫 단계를 `SKILL.md` 앞부분에 둔다. Claude Code는 컨텍스트 압축 후 스킬 앞부분만 남길 수 있다. [2]

## 8. 이 저장소 스킬 구성에 주는 시사점

- frontmatter는 표준 6필드로 제한하고 `name`은 폴더 이름과 같게, 소문자·하이픈으로. `claude`가 들어간 이름은 쓰지 않는다.
- `description`은 3인칭 영어 또는 한국어로, 앞부분에 "OBJ", "three.js", "가구 사이즈 조절기", "iframe" 같은 트리거 단어를 둔다. 1,024자 표준 한도보다 훨씬 짧게.
- 고정 코드(OBJ 파서, 변형 엔진, 뷰어 템플릿)는 `assets/`(복사해 쓰는 템플릿)나 `scripts/`(실행하는 도구)로 두고, AI가 쓰는 config JSON의 스키마는 `references/`에, 검증 스크립트는 `scripts/`에 둔다. 검증 루프를 워크플로 단계에 명시한다.
- 스킬 간 호출 표준이 없으므로, 여러 스킬로 쪼갤 경우 각 스킬이 혼자서도 완결되게 만들고, 연결은 본문의 "다음엔 `xxx` 스킬" 문장으로만 한다. 공유 고정 코드가 여러 스킬에 필요하면 한 스킬로 합치는 쪽이 단순하다.
- 배포 위치는 `.agents/skills/`(Codex·Cursor·Copilot)와 `.claude/skills/`(Claude Code·Cursor·Copilot) 두 곳을 고려한다. 저장소 안 원본 하나를 두고 설치 안내에서 복사하게 하는 방식이 Windows에서도 안전하다.
- 자동 발동이 없는 환경용으로 `AGENTS.md`(또는 README)에 스킬 카탈로그와 "먼저 `SKILL.md`를 읽어라" 지시를 넣는다.

## 9. 확인하지 못한 것

- Claude Code의 `.agents/skills/` 지원 여부(공식 문서에 없음, 기능 요청 이슈만 확인).
- Cursor가 `license`, `compatibility`, Claude Code 전용 필드를 만났을 때의 동작.
- GitHub Copilot이 지원하는 frontmatter 필드와 수동 호출 방법(문서 페이지에 없음).
- agentskills.io 공식 클라이언트 목록(페이지가 JS 렌더링이라 읽지 못함).
- `skills-ref validate` 실제 동작(실행하지 않음).
- 스킬 본문에서 다른 스킬 이름을 언급했을 때 Codex·Cursor가 실제로 그 스킬을 불러오는지(실험하지 않음).

## 출처

1. Agent Skills Specification — https://agentskills.io/specification
2. Claude Code, "Extend Claude with skills" — https://code.claude.com/docs/en/skills
3. OpenAI, Codex/ChatGPT "Build skills" (구 https://developers.openai.com/codex/skills 에서 308 리다이렉트) — https://learn.chatgpt.com/docs/build-skills
4. Cursor, Agent Skills — https://cursor.com/docs/context/skills
5. GitHub Docs, About agent skills — https://docs.github.com/en/copilot/concepts/agents/about-agent-skills
6. Anthropic, Skill authoring best practices — https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices
7. Agent Skills, How to add skills support to your agent — https://agentskills.io/client-implementation/adding-skills-support
8. Agent Skills, Using scripts in skills — https://agentskills.io/skill-creation/using-scripts
9. Anthropic, Agent Skills overview — https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview
10. AGENTS.md — https://agents.md/
