// 이 저장소의 빌드 단계. 사용법: npm run skill
// core/를 skills/ott-setup/scripts/core/로 통째로 복사한다(ott-setup이 사용자 프로젝트에 설치하는 사본).
// 화면 연결 약속 문서(docs/screen.md, docs/channel.md)는 화면 파일을 고치는 스킬(ott-plan, ott-build, ott-review)의 references/로,
// 통로 문서(docs/channel.md)는 붙이기 스킬(ott-embed)의 references/로 복사한다.
// 사본은 커밋한다(스킬 폴더만 복사해도 설치되게). 시험이 core/와 같은지 본다. MANIFEST는 설치할 때 쓰므로 넣지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST } from '../core/manifest.mjs';

const SCREEN_DOCS = ['screen.md', 'channel.md'];
const DOCS = { 'ott-plan': SCREEN_DOCS, 'ott-build': SCREEN_DOCS, 'ott-review': SCREEN_DOCS, 'ott-embed': ['channel.md'] };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'skills', 'ott-setup', 'scripts', 'core');
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(path.join(root, 'core'), dest, { recursive: true, filter: (src) => path.basename(src) !== MANIFEST });
console.log(`core/ → ${path.relative(root, dest)}`);
for (const [skill, docs] of Object.entries(DOCS)) {
  fs.mkdirSync(path.join(root, 'skills', skill, 'references'), { recursive: true });
  for (const doc of docs) {
    fs.copyFileSync(path.join(root, 'docs', doc), path.join(root, 'skills', skill, 'references', doc));
    console.log(`docs/${doc} → skills/${skill}/references/${doc}`);
  }
}
