---
name: ott-setup
description: OBJ 조절기 프로젝트를 셋업하거나 스킬 갱신 뒤 core/를 바꾼다. 사용자가 ott-setup을 부를 때만 쓴다(스스로 고르지 않는다).
disable-model-invocation: true
---

# ott-setup

조절기 전용 프로젝트 폴더(지금 작업 폴더)에 고정 코드 `core/`를 설치하고, 쓸 OBJ와 물체ID를 정해 `config.json`을 시작한다. 이미 셋업한 프로젝트에서는 OBJ가 바뀌었는지와 `core/`가 이 스킬과 다른지를 다룬다.

흐름은 **탐색 → 발견 보고 → 한 번에 한 질문 → 초안 확인 → 쓰기**다. 결정적인 일은 모두 이 파일 옆의 `scripts/setup.mjs`가 하고, 너는 질문과 확인을 맡는다. 아래 `<스킬>`은 이 `SKILL.md`가 있는 폴더다.

## 1. Node 확인

`node --version`을 돌린다. 명령이 없거나 20보다 낮으면 아무 파일도 만들지 말고 멈춘다: "Node 20 이상이 필요해요. https://nodejs.org 에서 LTS를 설치한 뒤 다시 부르세요." 스크립트도 같은 검사를 하고 쓰기 전에 멈춘다.

## 2. 탐색

```
node <스킬>/scripts/setup.mjs inspect .
```

아무것도 쓰지 않고 Node·헤드리스 브라우저·프로젝트 상태·OBJ 목록(물체ID 제안 포함)·OBJ 변경·`core/` 차이를 보고한다. `[멈춤]`이 나오면(이 스킬이 만들지 않은 `core/`·`lib/`·`config.json`이 있음) 그 문장을 전하고 끝낸다: 빈 폴더에서 다시 시작하도록 안내한다.

## 3. 발견 보고와 질문

찾은 것을 짧게 알린다. 헤드리스 브라우저가 없다는 알림은 그대로 전하고 설치를 권하지 않는다. 그다음 아래 절을 순서대로, 한 절에 답 하나씩 받는다. 각 절은 추천 답을 먼저 내밀어 한마디로 받을 수 있게 하고, 탐색이 이미 답을 정했으면 건너뛴다.

**A. OBJ.** 하나뿐이고 `obj/` 안이면 묻지 않는다. 없으면 위치를 묻고 `obj/`에 두길 권한다. 여러 개면 어느 것인지 물어 하나만 쓴다. `obj/` 밖이면 `obj/`로 복사를 추천한다(원본은 건드리지 않음, `--copy`). 거절하면 그 경로를 그대로 쓴다.

**B. 물체ID와 이름.** `inspect`의 제안을 추천 답으로 낸다. 한글 등 영문이 아닌 이름이면 뜻을 살린 영문 소문자·숫자·하이픈 ID를 네가 제안한다. 첫 `ott-build` 전까지는 다시 셋업해서 바꿀 수 있다고 알린다. 이름(`--name`)은 사람이 읽는 이름이고, 묻지 않으면 ID와 같다.

**C. OBJ가 바뀜** (셋업한 프로젝트에서 `inspect`나 `install`이 "OBJ가 바뀌었어요" 또는 "config.json을 읽을 수 없어요"라고 할 때). 판정은 OBJ 내용의 해시로 하므로, 같은 OBJ를 옮긴 것은 바뀐 것이 아니고 경로만 고쳐진다. 지워질 것(`config.json`·`spec.md`·`lib/`)을 그대로 보여 주고 동의를 묻는다. 거절하면 아무것도 하지 않고 끝낸다. `ext/`·`screen/`·`cases/`·`obj/`는 남는다.

**D. core/ 갱신** (`inspect`가 `core/` 차이를 알릴 때). `node <스킬>/scripts/setup.mjs update .`로 바뀐 파일 목록을 보여 주고 교체할지 묻는다. 옛 `core/`는 `core.bak/` 한 칸에 남고, `config.json`·`ext/`·`screen/`·`obj/`는 그대로이며, 갱신하지 않고 지금 `core/`로 계속 써도 된다(`lib/`는 자립)고 함께 알린다.

## 4. 초안 확인

쓰기 전에 무엇이 생기거나 바뀌는지 보여 주고 확인을 받는다: OBJ 경로(복사 여부), 물체ID·이름, 그리고 새 프로젝트면 `obj/`, `core/`(+`MANIFEST`), `config.json`, `docs/agents/obj-configurator.md`, `AGENTS.md`(+`CLAUDE.md`)의 `## OBJ 조절기 스킬` 블록, `.gitignore`의 `core.bak/` 줄.

## 5. 쓰기

확인받은 답으로 실행한다.

```
node <스킬>/scripts/setup.mjs install . --obj <OBJ 경로> --item <물체ID> [--name <이름>] [--copy] [--reset]
node <스킬>/scripts/setup.mjs update . --yes
```

- `--reset`은 C에서 동의를 받았을 때만 붙인다. 없이 돌리면 OBJ가 바뀐 프로젝트에서는 경고만 내고 종료 상태 3으로 멈춘다.
- `update`의 `--yes`는 D에서 동의를 받았을 때만 붙인다.
- 둘 다 마지막에 `node core/ott.mjs check`를 한 번 돌린다. 그 출력을 고치지 말고 그대로 보여 준다. 새 프로젝트에서 `/parts`가 빠졌다는 오류는 정상이다: `ott-plan`이 채운다. 갱신 직후의 오류는 약속이 깨진 곳이고, `ott-plan`(설정)과 `ott-review`(`ext/`·`screen/`)가 고친다.
- 종료 상태 3이면 C나 D의 동의가 필요하다는 뜻이다. 1이나 2면 스크립트의 문장을 전하고 멈춘다: 입력·충돌 문제면 아무것도 쓰지 않았고, "check가 돌지 못했어요"면 쓰기는 끝났지만 `core/`가 망가진 것이다.

## 끝

무엇을 만들었고 무엇이 남았는지 보고한다(OBJ, 물체ID, `check` 결과 요약, 브라우저 유무).

다음 단계: 사람 호출 — `ott-plan`.
