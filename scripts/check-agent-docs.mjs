#!/usr/bin/env node
// Checks the agent docs: front matter on every context leaf and skill, every
// relative link and anchor resolves, and the context index lists every leaf
// and skill. See .agents/context/project/agent-docs.md.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const CONTEXT = join(root, '.agents/context');
const SKILLS = join(root, '.agents/skills');
const INDEX = join(CONTEXT, 'README.md');

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith('.md') ? [path] : [];
  });

const leaves = walk(CONTEXT).filter((p) => p !== INDEX);
const skills = walk(SKILLS);
const files = [INDEX, ...leaves, ...skills, join(root, 'AGENTS.md'), join(root, 'README.md')];
const errors = [];
const fail = (file, message) => errors.push(`${relative(root, file)}: ${message}`);

function frontMatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) return null;
  return Object.fromEntries(
    match[1]
      .split('\n')
      .filter((line) => /^[\w-]+:/.test(line))
      .map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]),
  );
}

// Strip fenced blocks (and, for links, inline code) so examples are not checked.
const unfenced = (text) => text.replace(/^```[\s\S]*?^```/gm, '');
const prose = (text) => unfenced(text).replace(/`[^`\n]*`/g, '');

// GitHub's heading anchors: lowercase, drop punctuation, spaces to hyphens,
// repeated headings suffixed -1, -2, …
const anchorCache = new Map();
function anchors(file) {
  if (!anchorCache.has(file)) {
    const seen = new Map();
    const set = new Set();
    for (const [, heading] of unfenced(readFileSync(file, 'utf8')).matchAll(/^#{1,6} (.+)$/gm)) {
      const base = heading
        .replace(/`/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N} _-]/gu, '')
        .replace(/ /g, '-');
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      set.add(n ? `${base}-${n}` : base);
    }
    anchorCache.set(file, set);
  }
  return anchorCache.get(file);
}

for (const file of leaves) {
  const fm = frontMatter(readFileSync(file, 'utf8'));
  if (!fm?.name || !fm?.description) fail(file, 'front matter needs name and description');
}

for (const file of skills.filter((p) => p.endsWith('/SKILL.md'))) {
  const fm = frontMatter(readFileSync(file, 'utf8'));
  const folder = dirname(file).split('/').pop();
  if (!fm?.name || !fm?.description || !('when-to-use' in fm)) {
    fail(file, 'front matter needs name, description and when-to-use');
  } else if (fm.name !== folder) {
    fail(file, `name "${fm.name}" does not match folder "${folder}"`);
  }
}

for (const file of files) {
  for (const [, href] of prose(readFileSync(file, 'utf8')).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:)/.test(href)) continue;
    const [path, anchor] = href.split('#');
    const target = path
      ? path.startsWith('/')
        ? join(root, path)
        : resolve(dirname(file), path)
      : file;
    if (!existsSync(target)) fail(file, `broken link ${href}`);
    else if (anchor && target.endsWith('.md') && !anchors(target).has(anchor)) {
      fail(file, `missing anchor ${href}`);
    }
  }
}

const indexed = new Set(
  [...prose(readFileSync(INDEX, 'utf8')).matchAll(/\]\(([^)#\s]+)/g)].map(([, href]) =>
    href.startsWith('/') ? join(root, href) : resolve(CONTEXT, href),
  ),
);
for (const file of [...leaves, ...skills.filter((p) => p.endsWith('/SKILL.md'))]) {
  if (!indexed.has(file)) fail(file, 'not listed in .agents/context/README.md');
}

if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`\n${errors.length} problem(s) in the agent docs.`);
  process.exit(1);
}
console.log(`agent docs ok: ${leaves.length} leaves, ${skills.length} skill files`);
