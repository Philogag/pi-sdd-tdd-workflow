#!/usr/bin/env node
/**
 * 校验本仓库同时满足三种安装方式的约定：
 *
 *   1. pi package     —— package.json 的 `pi.skills` 指向 ./skills
 *   2. npx skills add —— 仓库内 `skills/<name>/SKILL.md` 可被发现（name 与目录同名）
 *   3. npx skills sync / skills pack —— `skills/` 目录 + package.json `skills` 字段
 *
 * 用法：node scripts/check-skills.mjs   （或 npm run check）
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_DIR = join(ROOT, 'skills');
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

/** 解析 SKILL.md 的 YAML frontmatter（只支持技能用到的简单子集）。 */
function parseFrontmatter(text) {
  if (!text.startsWith('---\n') && !text.startsWith('---\r\n')) {
    return { data: null, body: text };
  }
  const lines = text.split(/\r?\n/);
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }
  if (end === -1) return { data: null, body: text };

  const data = {};
  let key = null;
  for (const raw of lines.slice(1, end)) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = /^([A-Za-z0-9_.-]+):\s*(.*)$/.exec(line);
    if (m && !raw.startsWith(' ')) {
      key = m[1];
      const value = m[2].trim();
      data[key] = /^[>|][+-]?$/.test(value) ? '' : value.replace(/^["']|["']$/g, '');
      continue;
    }
    if (key && raw.startsWith(' ')) {
      data[key] = `${data[key] ? `${data[key]} ` : ''}${line.trim()}`.trim();
    }
  }
  return { data, body: lines.slice(end + 1).join('\n') };
}

function listSkillDirs() {
  if (!existsSync(SKILLS_DIR)) {
    fail('缺少 skills/ 目录：npx skills 无法发现任何技能');
    return [];
  }
  return readdirSync(SKILLS_DIR)
    .filter((name) => !name.startsWith('.'))
    .filter((name) => statSync(join(SKILLS_DIR, name)).isDirectory())
    .sort();
}

function checkSkill(name) {
  const dir = join(SKILLS_DIR, name);
  const skillMd = join(dir, 'SKILL.md');
  if (!existsSync(skillMd)) {
    fail(`${name}: 缺少 SKILL.md（npx skills 只认 skills/<name>/SKILL.md）`);
    return;
  }
  const text = readFileSync(skillMd, 'utf8');
  const { data, body } = parseFrontmatter(text);
  if (!data) {
    fail(`${name}: SKILL.md 缺少 --- 包裹的 frontmatter`);
    return;
  }

  if (!data.name) fail(`${name}: frontmatter 缺少 name`);
  else if (data.name !== name) fail(`${name}: frontmatter name "${data.name}" 与目录名不一致`);
  else if (!NAME_RE.test(data.name)) fail(`${name}: name 只允许小写字母/数字/.-_，最长 64`);

  if (!data.description) fail(`${name}: frontmatter 缺少 description（npx skills 用它做检索与展示）`);
  else if (data.description.length > 1024) warn(`${name}: description 超过 1024 字符，部分客户端会截断`);

  if (!data.license) warn(`${name}: 建议补 license 字段（与 LICENSE 一致）`);

  // 跨技能引用必须指向同仓库的其他技能：npx skills add 会把各技能作为同级目录安装
  for (const [, ref] of body.matchAll(/\.\.\/([A-Za-z0-9._-]+)\//g)) {
    if (!existsSync(join(SKILLS_DIR, ref, 'SKILL.md'))) {
      warn(`${name}: 引用了不存在的同级技能 ../${ref}/`);
    }
  }

  // SKILL.md 中提到的资源必须随仓库发布（本技能目录，或同级技能目录）
  for (const [, rel] of body.matchAll(/(templates\/[A-Za-z0-9._/-]+\.md)/g)) {
    if (existsSync(join(dir, rel))) continue;
    const inSibling = dirs.some((sibling) => existsSync(join(SKILLS_DIR, sibling, rel)));
    if (!inSibling) fail(`${name}: SKILL.md 引用的 ${rel} 在仓库内不存在`);
  }

  if (existsSync(join(dir, 'templates')) && !existsSync(join(dir, 'schema.yaml'))) {
    fail(`${name}: 有 templates/ 但缺少 schema.yaml`);
  }
}

function checkPackageJson(dirs) {
  const pkgPath = join(ROOT, 'package.json');
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  } catch (err) {
    fail(`package.json 无法解析: ${err.message}`);
    return;
  }

  // pi package：pi.skills 必须指向真实目录
  const piSkills = pkg.pi?.skills ?? [];
  if (piSkills.length === 0) warn('package.json 缺少 pi.skills（pi install 将装不到技能）');
  for (const entry of piSkills) {
    const target = resolve(ROOT, entry);
    if (!existsSync(target) || !statSync(target).isDirectory()) {
      fail(`package.json pi.skills 指向不存在的目录: ${entry}`);
    }
  }

  // npx skills sync：npm 包需要把 skills/ 一起发布
  const files = pkg.files ?? [];
  if (!files.includes('skills')) fail('package.json files 未包含 "skills"，npm 包不会带上技能');
  else if (files.includes('skills/')) warn('package.json files 建议写 "skills"（目录），而非 "skills/"');

  // skills pack：字段里的远端条目必须带 ref，局部路径不被规范允许
  for (const entry of pkg.skills ?? []) {
    const source = typeof entry === 'string' ? entry : entry?.source;
    if (!source) {
      fail(`package.json skills 条目缺少 source: ${JSON.stringify(entry)}`);
      continue;
    }
    if (/^\.{0,2}\//.test(source) || /^[A-Za-z]:\\/.test(source)) {
      fail(`package.json skills 条目不能是本地路径（应使用 skills/ 目录）: ${source}`);
      continue;
    }
    const pinned =
      source.includes('#') || /\/tree\/[^/]+\//.test(source) || Boolean(entry?.ref);
    if (!source.startsWith('npm:') && !pinned) {
      warn(`package.json skills 条目未固定 ref，消费者可能拿到不同版本: ${source}`);
    }
  }

  // 每个技能都应在 npm 包内（skills 目录整体发布即可，这里只做存在性提示）
  if (dirs.length === 0) fail('skills/ 下没有任何技能目录');
}

const dirs = listSkillDirs();
const names = new Set();
for (const name of dirs) {
  if (names.has(name)) fail(`技能名重复: ${name}`);
  names.add(name);
  checkSkill(name);
}
checkPackageJson(dirs);

for (const message of warnings) console.warn(`warn  ${message}`);
for (const message of errors) console.error(`error ${message}`);
console.log(`checked ${dirs.length} skill(s): ${dirs.join(', ') || '(none)'}`);

if (errors.length > 0) {
  console.error(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
  process.exit(1);
}
console.log(`ok — ${warnings.length} warning(s)`);
