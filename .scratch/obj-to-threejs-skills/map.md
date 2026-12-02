# OBJ → three.js 조절기 스킬 세트

Label: wayfinder:map

## Destination

스킬 세트 명세가 확정된 상태. 스킬 목록, 단계별 입력·출력, 고정 코드 범위, 설정 JSON 형식, 내보내기 통로 형식, 조절기 붙이는 방식이 모두 정해져서 바로 제작 티켓(`to-spec` → `to-tickets`)으로 나눌 수 있다.

## Notes

- 답변은 한국어 "~요"체. 용어는 `GLOSSARY.md`를 따른다.
- 결정 티켓은 `grilling` + `domain-modeling` 스킬로 푼다.
- 배경 자료: `references/` 전체 (로컬 전용, 비공개). 시험용 OBJ: `examples/` (로컬 전용).
- 차트 단계에서 확정한 전제:
  - 결과물은 스킬(Agent Skills 표준 `SKILL.md` 폴더). Claude 외 AI는 `AGENTS.md`에서 경로를 안내받는다.
  - 스킬에는 고정 코드(OBJ 파서 + 구간 변형 엔진 + 뷰어 틀)가 들어가고, AI는 상품별 **설정 JSON**을 쓴다. 구간과 내장 변형으로 안 될 때만 **확장 변형** 파일과 사례를 추가로 쓴다([고정 엔진이 맡을 기능](issues/06-engine-scope.md)). "구현하기" 단계는 설정 JSON 작성 + 검사기 통과다.
  - 조절기 결과물은 상품별 정적 파일 폴더이고, 기존 HTML에 iframe 같은 박스로 붙인다 (참고: kilo.nl 상품 페이지).
  - 조절기는 바뀐 값을 밖으로 내보내는 **통로**만 가진다. 받아서 무엇을 할지는 쓰는 사람 몫이다.
- 스킬은 결과를 받는 약속과 검사에 필요한 것만 정한다. 푸는 방법까지 묶으면 결과가 평이해지므로, 어려운 문제는 범용 AI가 스스로 풀게 둔다.
- `to-spec` 전에 [프로젝트 폴더 규약](issues/05-project-layout.md)의 최종 폴더 구조를 다시 검토한다.
- 현재 스킬 흐름은 [파츠 구분 단계의 방식](issues/07-part-naming.md)을 따른다. 아래의 처음 흐름 중 파츠 구분·슬라이더 구성은 `ott-plan`, 구현 명세 정리는 `ott-spec`이 맡는다([슬라이더 구성 단계의 방식](issues/08-slider-setup.md)).
- 사용자가 준 흐름: 셋업 → 파츠 구분 → 슬라이더 구성 → 구현 명세 정리 → 구현 → 코드 리뷰 → 붙이기 안내(wizard).
- 셋업 요구: `setup-matt-pocock-skills`를 본뜬 자체 셋업 스킬(`ott-setup`), OBJ 위치를 안 적으면 묻기, 되도록 프로젝트 안 `obj/` 폴더에 넣게 하기.

## Decisions so far

<!-- 닫힌 티켓마다 한 줄: - [티켓 제목](issues/NN-slug.md): 요지 -->

- [Agent Skills 표준 형식 조사](issues/01-agent-skills-format.md): `name`·`description`만 필수, 고정 코드는 `scripts/`·`assets/`, 스킬 간 호출 표준 없음, 설치 위치는 `.claude/skills/`·`.agents/skills/` 두 곳
- [kilo.nl 조절기의 삽입·값 전달 방식 조사](issues/02-kilo-embed.md): kilo는 DOM 직접 마운트+서버 저장 키, 범용 SaaS는 iframe+postMessage. 제안은 iframe + `{type, version, payload}` 이벤트(`ready`/`change`/`submit`), 값 자체를 싣기
- [three.js 불러오는 방식 조사](issues/03-threejs-loading.md): 0.147 UMD는 낡음(r161에서 삭제). 권장은 최신 r187 버전 고정 + esbuild 단일 IIFE 번들 동봉. 조명·색 재조정 필요, WebGL 2 필수
- [스킬 구성과 단계 연결](issues/04-skill-structure.md): 단계별 `ott-*` 스킬 + 안내 스킬 `ott-ask`, 전부 사용자 호출(`build`→`review`만 이어 감, 합치지 않음), 설정 JSON의 확인 표시로 재개, 고정 코드는 `ott-setup`이 프로젝트에 설치
- [프로젝트 폴더 규약](issues/05-project-layout.md): 전용 프로젝트에 조절기 하나, 루트에 `obj/`·`core/`(고정 코드)·`lib/`(올리는 조절기 폴더)·`config.json`·`spec.md`·`screen/`·`ext/`·`cases/`(파일·폴더 이름은 모두 영어)
- [고정 엔진이 맡을 기능](issues/06-engine-scope.md): 구간(폭 0 포함) → 내장 변형 → 확장 변형(별도 파일), 형상 유지는 확인 후 설정에 기록, 한계 자동 계산·역산·노멀은 엔진, 확장 변형은 `cases/` 파일+색인 사례로 남김(RAG 안 씀), [ADR-0001](../../docs/adr/0001-ai-extension-transforms.md)
- [파츠 구분 단계의 방식](issues/07-part-naming.md): 세 단계를 `ott-plan`으로 통합, AI가 추측하고 미정만 질문(확인은 선택), 전체 수정은 `ott-attr-edit` HTML, 이름은 설정의 대응표(`묶음 이름 + 번호`), 고객 화면 파츠 표시는 기본 끔
- [슬라이더 구성 단계의 방식](issues/08-slider-setup.md): `ott-spec` 분리(`spec.md`가 있어야 구현), `ott-plan`이 모든 의문을 묻기, 슬라이더 지시 필수, 연동·따라 바뀌는 치수는 확정, 두께는 연속값, 파일명 영어
- [뷰어 틀과 박스 형태](issues/09-viewer-box.md): 기본 레이아웃은 꽉 찬 3D + 왼쪽 떠 있는 버튼 + 조절기 안 오른쪽 패널(좁으면 아래), 분해는 바닥에 납작하게 펼치기, 최소 360×600, 부모에서는 밝게·어둡게와 강조색만
- [레이아웃 수정 스킬의 범위](issues/19-layout-edit.md): `ott-plan`이 예시 화면을 보여 주고 묻기, 나중 수정도 `ott-plan`(`ott-layout-edit`는 이후 없앰), 기본값은 최초 실행의 출발점이고 유지해도 사용자 레이아웃, 배치는 별도 화면 파일로 자유(기본값만 둠), 고정 코드는 수정 안 함, `ott-review`가 실행해 설정 JSON과 비교, [ADR-0002](../../docs/adr/0002-free-screen-files.md)
- [화면 파일과 고정 코드의 연결 약속](issues/20-screen-contract.md): 화면 파일은 `screen/`의 HTML·CSS·JS, 기본 레이아웃도 화면 파일(없을 때만 복사), 화면은 `ott` 객체만 사용, 치수 이름표는 고정 코드가 만듦, 약속 번호 안에서는 추가만
- [확장 변형의 입출력 약속](issues/17-extension-contract.md): `ext/`의 classic 스크립트, 모든 파츠를 읽고 새 좌표(또는 새 좌표와 면)를 돌려줌, 계산 방법은 자유(같은 입력에 같은 답만), 정밀 간섭은 확장 검사 `overlap`, 오류면 마지막 값에서 멈춤, `cases/`는 루트의 기록
- [설정 JSON 형식](issues/11-config-json.md): 구간은 `grow` 이름의 늘이는 양을 늘리고, 슬라이더는 모두 "잰 치수 + 늘이는 양" 한 모양(함께 풀어 값 유지), 미정·사람이 정한 값은 `marks`에 JSON 경로로, 검사기 문장은 `[오류|알림] /경로: 한국어 문장`
- [구현 명세 체크리스트 형식](issues/12-spec-checklist.md): `ott-build`는 `spec.md`를 읽고, 끝의 JSON 블록에 `config.json` 전체를 담음(표·블록은 고정 스크립트), 순서대로 체크하는 작업 목록, 확인할 동작은 설정에 담고 리뷰가 판정, 어긋나면 블록이 `config.json`을 덮어씀
- [고정 스크립트의 실행 환경](issues/21-script-runtime.md): Node.js 20 이상 하나(Python 없음), 설치는 Node뿐·`npm install` 없음, `node core/ott.mjs check|spec|review` 진입점, 값·형상은 Node 엔진·화면 확인은 브라우저 있을 때만, Node 없으면 `ott-setup`이 멈추고 안내
- [OBJ 파서를 오픈소스로 교체할지](issues/22-obj-parser-choice.md): 직접 짠 파서 유지 + 보강 3건(`g` 앞의 면·`\` 줄 이음·범위 밖 인덱스), `OBJLoader`는 검증 기준, 이름 없는 그룹은 파츠로 만들지 않고 알림 후 `ott-plan`이 질문
- [코드 리뷰 단계의 검사 항목](issues/13-review-checks.md): `ott-review`는 검사하고 바로 고침(`review.md` 없음, 결과는 대화로만), 해시·슬라이더 세 점·형상·화면·확장 검사, `code-review`는 있으면 Spec 축만 씀, 고치는 곳은 `config.json`·`ext/`·`screen/`(`spec.md`·`core/`는 안 건드림), 최대 3번 반복
- [내보내기 통로 형식](issues/10-export-channel.md): `postMessage` 하나(`ready`/`change`/`share`/`submit`, `{type, version, payload}`), payload는 `itemId`·`unit`·`values`·`finish`·`size`, 시작값은 주소 `#values`로만, 보낼 곳은 `origin=` 없으면 안 보냄, 단독으로 열면 자기 창에 보냄, 통로 `version`은 약속 번호와 따로·추가만

- [붙이기 안내 wizard](issues/14-embed-wizard.md): `ott-embed`는 Node 마법사로 사람 몫 4단계(주소·`origin`·테마·눈 확인)만, 위치는 후보 하나 확인, 로컬 HTML만 직접 고침(표시 주석, `.bak`), iframe 코드와 받는 예시까지만 씀, 주소·테마·레이아웃은 전역 `~/.ott/`, [ADR-0003](../../docs/adr/0003-global-user-defaults.md)

- [사례 자료 활용 방식](issues/15-case-usage.md): 기존 조절기 세 개는 사례로 안 싣고 일반 규칙만 가이드에, 사례는 `ott-review` 통과 뒤 `cases/`와 `~/.ott/cases/`에 자동 기록(새 스킬 없음), `case.md` 앞머리 다섯 항목, 쓸지는 `ott-plan`이 묻고 기본은 그대로 쓰기, `ott-layout-edit`는 `ott-plan`에 흡수

- [OBJ를 결과물에 싣는 방식](issues/16-obj-delivery.md): `fetch` 안 함, `ott-build`가 파싱 결과를 `lib/model.js`(classic 스크립트)로 씀, 원문 동봉(B)은 보류하고 비교 자료 보존, 5MB 넘으면 알림, OBJ 바뀌면 `ott-setup` 경고 후 새로 시작·`ott-build`는 해시 다르면 멈춤, [ADR-0004](../../docs/adr/0004-parsed-model-file.md)

- [수정 페이지의 모양과 결과 형식](issues/18-attr-edit-page.md): B안(위 3D + 아래 미정 카드 서랍, 전체는 접어 둠), 미정은 주황·사람이 정한 값은 초록, 내부값은 글로 요청, `config.json`+`lib/model.js`를 구운 `attr-edit.html`, 결과 복사는 바꾼 것만 `changes:[{path, op, value}]`
- [`ott-build`가 남기던 기록의 자리](issues/23-build-records.md): 새 파일 없음, 한 일은 대화 보고만·남는 상태는 `spec.md` 항목 끝 `(멈춤|리뷰 실패|확인 못 함|어긋남: 이유)` 표시, `ott-review`는 `ext/`·`screen/`만 고치고 그 밖은 `ott-plan`으로 보냄

- [스킬을 시험하는 방법](issues/24-skill-testing.md): 합성 시험 OBJ를 `tests/fixtures/`에 커밋(`examples/`는 로컬 확인용), 합격은 검사기 통과뿐·AI 간 결과 일치는 기준 아님, 결정적 층(`node --test`, 고정 코드 변경마다)과 AI 층(사람이 필요할 때, 대화 보고만)

- [설정 JSON과 고정 코드의 버전 관리](issues/25-versioning.md): 형식 번호 없음, `core/`는 파일 해시로 비교해 확인 후 통째 교체(옛 것은 `core.bak/` 한 칸만), 낡은 설정은 평소 `check` 오류로, 자동 변환 없이 `check`→`ott-plan`→`ott-review`, `lib/`에 `core/` 해시를 적어 낡으면 알림

- [예외적인 OBJ의 처리](issues/26-irregular-obj.md): 되도록 지원하고 파츠를 못 만들 때만 멈춤, 그룹 없으면 연결 성분 `조각 N` 후보(미정)를 `ott-plan`이 질문, 합쳐진 바디는 파츠 하나로 늘이기만(자동 분할 없음)·알림, 단위는 변환 없이 `unit`만 기록하고 `ott-plan`이 항상 질문

## Not yet specified

<!-- 비어 있음: 남은 안개는 모두 티켓으로 올리거나 범위 밖으로 뺐다. -->

## Out of scope

- 호스팅 (조절기 폴더를 어디에 올릴지).
- 특정 사이트(쇼핑몰 포함)와의 연동, 받는 쪽의 복원·범위 재검사·확인 화면.
- 가격 표시.
- CAD·Fusion 연동 (자동 등록 파이프라인은 실패로 결론 남).
- 부착 관계(`rules`)의 종류: 필요한 사례의 OBJ가 `examples/`에 없어 지금은 정할 수 없다. 사례가 생기면 새 노력으로 다룬다.
- 큰 OBJ(수십만 꼭짓점)의 성능: 5MB 넘으면 알리는 규칙만 둔다([OBJ를 결과물에 싣는 방식](issues/16-obj-delivery.md)). 성능 최적화는 만든 뒤 사례에서 정한다.
- MTL 처리: 사례도 MTL 없이 재질 이름으로 색을 추정했다. 이번 명세에서 다루지 않는다.
- 분해 보기에서 비스듬하거나 굽은 파츠의 배치: 기본은 바닥에 납작하게 펼치기로 정했다([뷰어 틀과 박스 형태](issues/09-viewer-box.md)). 예외 배치는 만들면서 정한다.
