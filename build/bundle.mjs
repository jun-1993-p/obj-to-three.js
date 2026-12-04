// 이 저장소의 빌드 단계(사용자 프로젝트에서는 돌지 않는다). 사용법: npm run bundle
// 만드는 것(둘 다 core/에 커밋해 스킬에 동봉한다. AI는 빌드 없이 복사만 한다):
//  - core/three.min.js: three.js r187 + OrbitControls를 전역 THREE로 내는 미니파이 IIFE 한 파일
//  - core/engine.js:    core/engine.mjs를 전역 OTT_ENGINE으로 내는 IIFE(브라우저용 같은 엔진)
// 번들 뒤에는 npm run skill로 스킬 안 core/ 사본도 맞춘다.
// engine.js 머리 주석에 engine.mjs의 해시를 적는다. 시험이 engine.mjs와 어긋났는지 이 해시로 본다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { fileHash } from '../core/manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = path.join(root, 'core');
const threeVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'three', 'package.json'), 'utf8')).version;
if (threeVersion !== '0.187.0') throw new Error(`three ${threeVersion}이 설치돼 있어요. 0.187.0(r187)만 번들해요.`);


await esbuild.build({
  entryPoints: [path.join(root, 'build', 'three-entry.mjs')],
  outfile: path.join(core, 'three.min.js'),
  bundle: true,
  format: 'iife',
  globalName: 'THREE',
  minify: true,
  target: 'es2020',
  legalComments: 'none',
  banner: { js: '/* three.js r187 + OrbitControls (MIT License, Copyright 2010-2026 three.js authors). build/bundle.mjs로 만든 파일, 손으로 고치지 않는다. */' },
});

await esbuild.build({
  entryPoints: [path.join(core, 'engine.mjs')],
  outfile: path.join(core, 'engine.js'),
  bundle: true,
  format: 'iife',
  globalName: 'OTT_ENGINE',
  target: 'es2020',
  banner: { js: `// engine.mjs sha256 ${fileHash(path.join(core, 'engine.mjs'))}\n// build/bundle.mjs로 만든 브라우저용 엔진, 손으로 고치지 않는다. engine.mjs를 고치면 npm run bundle.` },
});

for (const f of ['three.min.js', 'engine.js']) {
  console.log(`core/${f}: ${(fs.statSync(path.join(core, f)).size / 1024).toFixed(0)}KB`);
}
