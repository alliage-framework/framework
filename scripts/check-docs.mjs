#!/usr/bin/env node
// Checks the docs: front matter on every context leaf and skill, the context
// index lists every leaf and skill, every link and anchor of the agent docs
// and of the READMEs resolves, and so do the links of the website to this
// repository. See .agents/context/project/agent-docs.md.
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
// The README of the repository, of its directories, of each package and of each template
const readmes = ['.', 'packages', 'dists']
  .flatMap((dir) => [dir, ...readdirSync(join(root, dir)).map((name) => join(dir, name))])
  .map((dir) => join(root, dir, 'README.md'))
  .filter((file, index, all) => existsSync(file) && all.indexOf(file) === index);
// The pages of the website. Docusaurus resolves the links between them, and fails the build
// on a broken one: only their links to GitHub are checked here, which it knows nothing about
const pages = walk(join(root, 'website/docs'));
const files = [INDEX, ...leaves, ...skills, join(root, 'AGENTS.md'), ...readmes, ...pages];

// The repositories of the organization that still exist: the others were merged into this
// one, and what they held is here (.agents/context/project/monorepo-origin.md)
const ORGANIZATION = /^https?:\/\/github\.com\/alliage-framework\/([^/]+)(.*)$/;
const REPOSITORY = 'framework';
const REPOSITORIES = [REPOSITORY, 'alliage-framework.github.io'];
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

// What a link leads to in this repository; undefined when it leads elsewhere
function localTarget(file, url) {
  const [, repository, rest] = url.match(ORGANIZATION) ?? [];
  if (repository === REPOSITORY) {
    // A page of this repository on GitHub shows a file or a directory that is here
    const [inTree, path = ''] = rest.match(/^\/(?:tree|blob)\/[^/]+(\/.*)?$/) ?? [];
    return inTree || /^\/?$/.test(rest) ? join(root, path) : undefined;
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(url)) return undefined;
  if (!url) return file;
  return url.startsWith('/') ? join(root, url) : resolve(dirname(file), url);
}

for (const file of files) {
  for (const [, href] of prose(readFileSync(file, 'utf8')).matchAll(/\]\(([^)\s]+)\)/g)) {
    const [url, anchor] = href.split('#');
    const [, repository] = url.match(ORGANIZATION) ?? [];
    if (!repository && pages.includes(file)) continue;
    if (repository && !REPOSITORIES.includes(repository.replace(/\.git$/, ''))) {
      fail(file, `link to a former repository ${href}`);
      continue;
    }
    const target = localTarget(file, url);
    if (!target) continue;
    if (!existsSync(target)) {
      fail(file, `broken link ${href}`);
      continue;
    }
    // GitHub shows the README of a directory, under an anchor of its own: "#readme"
    const directory = statSync(target).isDirectory();
    const page = directory ? join(target, 'README.md') : target;
    const found =
      existsSync(page) && (anchors(page).has(anchor) || (directory && anchor === 'readme'));
    if (anchor && page.endsWith('.md') && !found) {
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
  console.error(`\n${errors.length} problem(s) in the docs.`);
  process.exit(1);
}
console.log(
  `docs ok: ${leaves.length} leaves, ${skills.length} skill files, ${readmes.length} READMEs, ${pages.length} website pages`,
);
