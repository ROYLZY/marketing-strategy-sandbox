import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const forbidden = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, '私钥'],
  [/\b(?:ghp_|github_pat_|sk-proj-|AKIA)[A-Za-z0-9_-]{14,}/, '疑似凭证'],
  [/\/Users\/[^/]+\/(?:Desktop|Documents|Downloads)\//, '私人文件路径'],
  [/ASUS|\bROG\b|京准通|\.sqlite3\b/i, '原工作资料标识'],
  [/https?:\/\/(?!www\.apache\.org|creativecommons\.org|docs\.github\.com|vite\.dev|registry\.npmjs\.org|opencollective\.com|tidelift\.com|github\.com|www\.w3\.org)[a-z0-9]/i, '未预期的远程地址'],
];

async function verifyFile(file) {
  const text = await readFile(file, 'utf8');
  for (const [pattern, label] of forbidden) {
    if (file.endsWith('.js') && /远程地址/.test(label)) continue;
    if (pattern.test(text)) throw new Error(file + '：' + label);
  }
}

async function scan(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isSymbolicLink() || /\.(?:map|xlsx|png|jpg|pdf|sqlite3?)$/i.test(file)) {
      throw new Error('发布目录含非预期文件类型：' + file);
    }
    if (item.isDirectory()) await scan(file);
    else await verifyFile(file);
  }
}

for (const directory of ['dist', 'docs', 'src', 'tests', '.github']) await scan(directory);
for (const file of ['README.md', 'CHANGELOG.md', 'package.json', 'package-lock.json', 'LICENSE']) await verifyFile(file);
const html = await readFile('dist/index.html', 'utf8');
if (!/(?:src|href)="\.\/assets\//.test(html)) throw new Error('静态资源须使用相对路径');
console.log('源码、文档和发布包通过项目发布检查。');
