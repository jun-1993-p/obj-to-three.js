# 01: 파서와 설정 검사 뼈대

**What to build:** `node core/ott.mjs check`가 합성 OBJ와 `config.json` 쌍을 읽어 `[오류|알림] /JSON 경로: 문장` 형식으로 검사 결과를 내는 가장 얇은 끝에서 끝까지의 길. OBJ 파서(직접 짠 것 유지, 보강 3건: `g` 앞의 면, `\` 줄 이음, 범위 밖 인덱스)와 설정 검사기의 첫 규칙(필수 항목, 파츠 이름·바운딩박스가 OBJ와 일치, `marks` 경로 존재)을 포함한다. 시험 뼈대(`node --test`, 합성 OBJ 정상 탁자·의자 2개를 `tests/fixtures/`에 커밋)도 여기서 만든다. 이후 모든 고정 코드 시험이 이 진입점 하나를 통해 쌓인다.

참고: [스펙](../../obj-to-threejs-skills/spec.md)의 "Implementation Decisions - 모델과 OBJ / 설정 JSON", "Testing Decisions". 프로토타입의 검사기는 버릴 코드다.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 합성 OBJ 정상 모델 2개와 짝이 되는 `config.json`이 `tests/fixtures/`에 있다(저작권 문제 없음).
- [ ] `check`가 정상 쌍에서 오류 0, 일부러 망가뜨린 설정에서 경로가 적힌 `[오류]`를 낸다.
- [ ] 파서 보강 3건이 각각 시험으로 확인된다(예외 없이 읽힘).
- [ ] 같은 이름 그룹 합침, 음수 인덱스, 4각형 이상 면의 삼각형 쪼개기가 시험된다.
- [ ] three.js `OBJLoader` 결과와 그룹 수·이름·꼭짓점 수가 같고 좌표 차이가 Float32 반올림 수준임을 시험이 보인다(`OBJLoader`는 시험 기준으로만 쓰고 고정 코드는 의존하지 않는다).
- [ ] Node 내장 모듈만 쓰고 `npm install` 없이 `node --test`가 돈다.
