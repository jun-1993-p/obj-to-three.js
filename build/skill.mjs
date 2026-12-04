// 이 저장소의 빌드 단계. 사용법: npm run skill
// core/를 skills/ott-setup/scripts/core/로 통째로 복사한다(ott-setup이 사용자 프로젝트에 설치하는 사본).
// 사본은 커밋한다(스킬 폴더만 복사해도 설치되게). 시험이 core/와 같은지 본다. MANIFEST는 설치할 때 쓰므로 넣지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST } from '../core/manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'skills', 'ott-setup', 'scripts', 'core');
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(path.join(root, 'core'), dest, { recursive: true, filter: (src) => path.basename(src) !== MANIFEST });
console.log(`core/ → ${path.relative(root, dest)}`);
