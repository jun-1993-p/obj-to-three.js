# 스킬 설치

이 폴더의 `ott-*` 폴더 하나가 스킬 하나다(Agent Skills 표준 `SKILL.md` + `scripts/`). 조절기 프로젝트(빈 폴더)의 아래 두 위치 중 하나에 **복사**한다. Windows에서는 심볼릭 링크 대신 복사가 안전하다.

- `.claude/skills/` — Claude Code
- `.agents/skills/` — 그 밖의 AI

```powershell
# Windows PowerShell (프로젝트 폴더에서)
New-Item -ItemType Directory -Force .claude\skills | Out-Null
Copy-Item -Recurse <이 저장소>\skills\ott-setup .claude\skills\
```

```sh
# macOS·Linux
mkdir -p .claude/skills && cp -R <이 저장소>/skills/ott-setup .claude/skills/
```

`.agents/skills/`에 둘 때는 위 경로의 `.claude`를 `.agents`로 바꾼다. 스킬은 사용자가 부를 때만 동작한다. 처음에는 `ott-setup`을 부른다. 셋업이 `AGENTS.md`에 설치된 스킬 목록과 경로를 적어 두므로, 스킬을 자동으로 찾지 못하는 AI도 그 경로의 `SKILL.md`를 읽고 따를 수 있다.

스킬을 갱신할 때는 같은 위치에 새 폴더를 다시 복사하고 `ott-setup`을 부른다. `core/`가 달라졌으면 바뀐 파일 목록을 보여 주고 확인을 받은 뒤 교체한다.

## 이 저장소에서

`skills/ott-setup/scripts/core/`는 저장소 `core/`의 사본이다. `core/`를 고친 뒤 `npm run skill`로 다시 복사한다(시험이 두 곳이 같은지 본다). 같은 명령이 화면 연결 약속 문서(`docs/screen.md`, `docs/channel.md`)를 화면 파일을 고치는 스킬(`ott-plan`, `ott-build`, `ott-review`)의 `references/`로, 통로 문서(`docs/channel.md`)를 `ott-embed`의 `references/`로 복사한다.

`ott-setup` 말고는 고정 코드를 따로 들고 있지 않다. 흐름 안내 `ott-ask`의 `scripts/ask.mjs`만 셋업 전에도 돈다(그때는 `ott-setup`을 권한다). 예를 들어 `ott-plan`의 `scripts/plan.mjs`(`ott-spec`의 `spec.mjs`, `ott-build`의 `build.mjs`도 같다)는 프로젝트의 `core/`(셋업이 설치한 것)를 불러 쓰므로, 셋업 전에 부르면 `ott-setup`부터 하라고 안내하고 멈춘다.
