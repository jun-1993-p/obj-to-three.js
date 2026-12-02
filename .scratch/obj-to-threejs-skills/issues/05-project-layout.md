# 프로젝트 폴더 규약

Type: grilling
Status: resolved

## Question

스킬을 쓰는 사람의 프로젝트에서 OBJ와 결과물은 어디에 놓이는가? `obj/` 폴더 규약, 상품 하나당 폴더 구조(설정 JSON, 조절기 페이지, 고정 코드 사본), 고정 코드를 상품마다 복사할지 한 곳에서 공유할지.

## Answer

### 전제

프로젝트는 조절기 제작 전용 폴더이고, 조절기는 하나다. 다른 상품은 새 프로젝트에서 만든다. 상품별 하위 폴더는 없다.

### 구조

```
<조절기 프로젝트>/
  obj/           # 입력: OBJ(+MTL)
  core/          # 고정 코드 (ott-setup이 설치)
  lib/           # 조절기 폴더 (고정 코드 사본 포함, 이것만 올림)
  config.json    # 설정 JSON
  spec.md        # 구현 명세
  screen/        # 화면 파일 (20번)
  ext/           # 확장 변형·확장 검사 (17번)
  cases/         # 사례 기록 (17번)
  core.bak/      # 옛 고정 코드 한 칸 (25번)
```

파일·폴더 이름은 모두 영어다(한글 이름 없음).

- 설정 JSON의 원본은 `config.json` 하나다.
- `lib/`는 구현 단계가 `core/`의 고정 코드를 복사해 만드는 결과다. 손으로 고치지 않고, 다시 구현하면 덮어쓴다. 폴더 하나만 올려도 동작한다.
- `core/`를 갱신해도 다시 구현하기 전까지 `lib/`는 바뀌지 않는다.
- 최종 폴더 구조는 `to-spec` 전에 다시 검토한다.

### OBJ

- `obj/` 밖의 OBJ를 알려 주면 `obj/`로 복사를 제안하고 원본은 건드리지 않는다. 거절하면 그 경로를 설정 JSON에 적어 쓴다.
- OBJ가 여러 개면 어느 것인지 물어 하나만 쓴다.

### 상품ID

OBJ 파일 이름을 영문 소문자·숫자·하이픈으로 바꿔 제안한다(`Ostrich-Table.obj` → `ostrich-table`). 한글 이름이면 AI가 영문 이름을 제안한다. 첫 `ott-build` 전까지 바꿀 수 있고, 이후 바꾸지 않는다([파츠 구분 단계의 방식](07-part-naming.md)). 폴더 이름에는 쓰지 않고 설정 JSON의 값으로만 둔다(내보내기 통로에서 상품 식별).

### 셋업의 충돌 처리

`ott-setup`은 `core/`·`lib/`·`config.json`이 이미 있고 이 스킬이 만든 것이 아니면, 덮어쓰지 않고 빈 폴더에서 시작하라고 안내한다.

## Comments

- [슬라이더 구성 단계의 방식](08-slider-setup.md): `명세.md`는 `spec.md`, `리뷰.md`는 `review.md`로 바꾼다.
- [레이아웃 수정 스킬의 범위](19-layout-edit.md): 프로젝트에 화면 파일이 추가된다. 위치는 [화면 파일과 고정 코드의 연결 약속](20-screen-contract.md)에서 정한다.
- [화면 파일과 고정 코드의 연결 약속](20-screen-contract.md): 화면 파일 위치는 프로젝트 루트의 `screen/`이다.

- [확장 변형의 입출력 약속](17-extension-contract.md): 프로젝트 루트에 `ext/`(확장 파일 원본)와 `cases/`(사례 기록)가 추가된다.

- [구현 명세 체크리스트 형식](12-spec-checklist.md): `spec.md`가 `config.json` 전체의 사본(JSON 블록)을 담고 `ott-build`는 그것을 읽는다. 다르면 블록으로 `config.json`을 덮어쓴다.

> **정정 ([23번](23-build-records.md))**: `review.md`·`리뷰.md`는 없다. 기록은 대화 보고와 `spec.md` 항목 끝 `(상태: 이유 한 줄)` 표시로 남긴다. `ott-review`는 `ext/`·`screen/`만 고치고, `config.json`·`spec.md`는 고치지 않고 `ott-plan`으로 보낸다.

> **정정 (spec.md)**: 쇼핑몰에 한정하지 않으려고 `product`·`productId`·상품ID를 `item`·`itemId`·물체ID로 바꾼다. 아래 본문은 기록으로 두고, 앞으로는 바뀐 이름으로 읽는다.
