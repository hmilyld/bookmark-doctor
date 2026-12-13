/**
 * 从 CHANGELOG.md 提取某个版本的段落，给 GitHub Release 当发布说明。
 * 用法：node tools/changelog.mjs 1.0.0
 */
import { readFileSync } from 'node:fs';

const version = process.argv[2];
if (!version) {
  console.error('用法：node tools/changelog.mjs <版本号>');
  process.exit(1);
}

const lines = readFileSync('CHANGELOG.md', 'utf8').split('\n');
const heading = new RegExp(`^##\\s+\\[?v?${version.replace(/\./g, '\\.')}\\]?`);
const start = lines.findIndex((line) => heading.test(line));

if (start === -1) {
  console.error(`CHANGELOG.md 里找不到 ${version} 的段落`);
  process.exit(1);
}

const body = [];
for (const line of lines.slice(start + 1)) {
  if (/^##\s/.test(line)) break;
  body.push(line);
}

console.log(body.join('\n').trim());
