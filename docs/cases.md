# 사례 형식

확장 변형을 쓴 조절기가 `ott-review`를 통과하면 사례로 남는다(skill-build 19). 남기는 곳은 프로젝트 `cases/`(기록)와 전역 `~/.ott/cases/`(ADR-0003)다. `ott-plan`은 전역 것만 읽는다(skill-build 16). 스킬 폴더에는 사례를 두지 않는다. 전역 `cases/`를 저장소에 복사하지 않는다(상품 정보가 남아 있다).

```
cases/
  INDEX.md            사례당 한 줄
  <이름>/case.md      앞머리 다섯 항목 + 본문(자유)
  <이름>/transform.js 확장 변형 파일
```

## `INDEX.md`

사례당 `- <이름>: <한 줄 요약>` 한 줄이다. `<이름>`은 폴더 이름이고 `/`·`\`가 없으며 `.`으로 시작하지 않는다. 그 밖의 줄은 읽지 않는다.

```
- twist-leg: 비틀린 다리의 길이 조절 — 축을 따라 회전량을 보간
```

## `case.md` 앞머리

`---` 사이에 `키: 값` 한 줄씩, 다섯 항목이다. 값은 한 줄 글이고 `features`만 쉼표로 나눈 태그다.

```
---
symptom: 다리가 비틀려 있어 구간 늘이기로는 비틀림이 늘어나지 않음
features: 비틀림, 다리, 세로축
solution: 높이에 따라 회전각을 다시 보간하는 확장 변형
caveats: 비틀림 축이 세로가 아니면 안 됨
contract: 1
---
```

- `contract`: 쓴 확장 변형 약속 번호(`OTT.extension`의 `contract`). 고정 코드의 번호와 다르면 `ott-plan`이 쓸 수 없는 사례로 알린다.

## 고른 결과

`ott-plan`이 맞는 사례 1~3개를 보이고 "그대로 쓸까요?"를 묻는다(기본 그대로 쓰기). 결과는 `config.json`의 `cases`(`<이름>` → `use`·`refer`·`skip`)와 `marks`의 `/cases/<이름>`(`user`: 질문과 답)에 적고, `ott-build`는 다시 묻지 않는다. `use`는 `~/.ott/cases/<이름>/transform.js`를 출발점으로 쓰고, `refer`는 읽기만 한다.
