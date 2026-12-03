#!/usr/bin/env node
// 고정 코드 진입점. 사용법: node core/ott.mjs <명령> [프로젝트 폴더]
// 명령: check  설정 JSON(config.json)을 OBJ와 맞춰 검사한다. 오류가 있으면 종료 상태 1.
import fs from 'node:fs';
import path from 'node:path';
import { parseObj } from './obj.mjs';
import { checkConfig, formatFinding } from './config-check.mjs';
import { loadExtensions } from './ext-load.mjs';

const [command, dirArg] = process.argv.slice(2);

function check(dir) {
  let config;
  try {
    config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch (e) {
    const why = e.code === 'ENOENT' ? '파일이 없어요.' : `JSON으로 읽을 수 없어요: ${e.message}`;
    return [{ level: '오류', path: '/', msg: `config.json: ${why}` }];
  }

  let model = null;
  const extra = [];
  const objRel = config && config.model && config.model.obj;
  if (typeof objRel === 'string' && objRel) {
    try {
      model = parseObj(fs.readFileSync(path.resolve(dir, objRel), 'utf8'));
    } catch (e) {
      extra.push({ level: '오류', path: '/model/obj', msg: `OBJ '${objRel}'를 읽을 수 없어요(${e.code ?? e.message}). 경로를 고치세요.` });
    }
    if (model) {
      for (const w of model.warnings) extra.push({ level: '알림', path: '/model/obj', msg: w });
      if (model.parts.length === 0) {
        extra.push({ level: '오류', path: '/model/obj', msg: 'OBJ에 면이 하나도 없어요. 면이 있는 OBJ를 쓰세요.' });
      }
    }
  }
  // 확장 파일(ext/)을 읽는다. 못 읽은 것은 파일 이름과 함께 알리고, 읽은 것은 검사기가 원본 값에서 돌려 본다.
  let exts;
  if (Array.isArray(config?.extensions)) {
    const loaded = loadExtensions(dir, config);
    exts = loaded.exts;
    for (const e of loaded.errors) extra.push({ level: '오류', path: e.path, msg: e.msg });
  }
  return [...checkConfig(config, model, exts), ...extra];
}

if (command === 'check') {
  const findings = check(path.resolve(dirArg ?? '.'));
  for (const f of findings) console.log(formatFinding(f));
  const errors = findings.filter((f) => f.level === '오류').length;
  console.log(`오류 ${errors}개, 알림 ${findings.length - errors}개`);
  process.exitCode = errors ? 1 : 0;
} else {
  console.error('사용법: node core/ott.mjs check [프로젝트 폴더]');
  process.exitCode = 2;
}
