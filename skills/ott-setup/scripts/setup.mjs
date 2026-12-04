#!/usr/bin/env node
// ott-setup의 결정적인 일. 질문·확인은 SKILL.md를 따르는 AI가 하고, 이 스크립트는 받은 답대로만 한다.
// 이 파일은 옛 Node에서도 읽히게 단순한 문법만 쓰고, Node 버전을 확인한 뒤에야 나머지(setup-work.mjs)를 불러온다.
// 사용법: node <스킬>/scripts/setup.mjs <명령> <프로젝트 폴더> [옵션]
//   inspect <dir>  아무것도 쓰지 않고 Node·브라우저·프로젝트 상태·OBJ 목록(물체ID 제안)·OBJ 변경·core/ 차이를 보고한다.
//   install <dir> --obj <OBJ 경로> --item <물체ID> [--name <이름>] [--copy] [--reset]
//           새 프로젝트: 고정 코드(core/+MANIFEST)·obj/·config.json·기록 문서·AGENTS.md 블록·.gitignore를 쓴다.
//           셋업한 프로젝트: config.json은 두고(물체ID는 첫 구현 전까지, OBJ 경로는 같은 내용일 때 맞춤) 기록 문서·블록을
//           새로 쓴다. core/는 update가 맡는다. OBJ 해시가 바뀌었거나 config.json을 읽을 수 없으면 --reset 없이는
//           경고만 하고 종료 상태 3. --reset이면 config.json·spec.md·lib/를 지우고 다시 시작한다. 마지막에 check를 돌린다.
//   update <dir> [--yes]  core/를 스킬과 파일 해시로 견준다. 다르면 목록만 보이고 종료 상태 3, --yes면 교체(core.bak/ 한 칸).
// 이 스킬이 만들지 않은 core/·lib/·config.json(core/MANIFEST 없음)이 있으면 어느 명령도 쓰지 않는다.
// 종료 상태: 0 됨, 1 아무것도 안 씀(Node·입력·충돌 문제) 또는 check가 돌지 못함, 2 사용법, 3 사용자 확인이 필요해 아무것도 안 씀.
import { nodeProblem } from './node-check.mjs';

var nodeBad = nodeProblem(process.versions.node);
if (nodeBad) {
  console.error(nodeBad);
  process.exit(1);
}

var USAGE = [
  '사용법: node setup.mjs inspect <프로젝트 폴더>',
  '       node setup.mjs install <프로젝트 폴더> --obj <OBJ 경로> --item <물체ID> [--name <이름>] [--copy] [--reset]',
  '       node setup.mjs update <프로젝트 폴더> [--yes]',
].join('\n');
// 명령마다 받는 옵션: true는 값 없는 표시, 'value'는 값을 하나 받는다
var OPTIONS = {
  inspect: {},
  install: { obj: 'value', item: 'value', name: 'value', copy: true, reset: true },
  update: { yes: true },
};

var argv = process.argv.slice(2);
var command = argv[0];
var known = OPTIONS[command];
var opt = {};
var dirArg = null;
var bad = known ? null : '명령';
for (var i = 1; known && !bad && i < argv.length; i++) {
  var m = /^--(.+)$/.exec(argv[i]);
  if (!m) {
    if (dirArg === null) dirArg = argv[i];
    else bad = argv[i];
  } else if (known[m[1]] === true) opt[m[1]] = true;
  else if (known[m[1]] === 'value' && i + 1 < argv.length) opt[m[1]] = argv[++i];
  else bad = argv[i];
}

if (bad) {
  if (known) console.error('모르는 인자예요: ' + bad + '. 아무것도 하지 않았어요.');
  console.error(USAGE);
  process.exitCode = 2;
} else {
  var path = await import('node:path');
  var work = await import('./setup-work.mjs');
  process.exitCode = work[command](path.resolve(dirArg === null ? '.' : dirArg), opt);
}
