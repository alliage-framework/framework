#!/usr/bin/env node
// Checks that the application templates of the "dists" directory work with the packages of this
// repository: each template is copied in a temporary directory, installed with the local packages
// (instead of the published ones), built and tested.
//
// Usage: node scripts/test-dists.mjs [dist...]   (packages must be built first)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PACKAGES_DIR = path.join(ROOT, 'packages');
const DISTS_DIR = path.join(ROOT, 'dists');
const COMMON_FILES_DIR = '.common';
const SCRIPTS = ['alliage:build', 'test:unit', 'test:integration'];

const run = (command, args, cwd) => {
  console.log(`\n$ ${command} ${args.join(' ')}`);
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alliage-dists-'));

// Packs every package, as it would be published
const tarballs = {};
for (const dir of fs.readdirSync(PACKAGES_DIR)) {
  const { name } = readJson(path.join(PACKAGES_DIR, dir, 'package.json'));
  const destination = path.join(workDir, 'tarballs', dir);
  execFileSync('pnpm', ['pack', '--pack-destination', destination], {
    cwd: path.join(PACKAGES_DIR, dir),
    stdio: 'ignore',
  });
  tarballs[name] = `file:${path.join(destination, fs.readdirSync(destination)[0])}`;
}

const allDists = fs
  .readdirSync(DISTS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== COMMON_FILES_DIR)
  .map((entry) => entry.name);
const dists = process.argv.length > 2 ? process.argv.slice(2) : allDists;

for (const dist of dists) {
  if (!allDists.includes(dist)) {
    throw new Error(`Unknown distribution "${dist}". Available ones: ${allDists.join(', ')}`);
  }
  console.log(`\n=== Testing the "${dist}" distribution ===`);
  const appDir = path.join(workDir, 'apps', dist);

  // Same steps as "create-alliage-app"
  fs.cpSync(path.join(DISTS_DIR, dist), appDir, { recursive: true });
  fs.cpSync(path.join(DISTS_DIR, COMMON_FILES_DIR), appDir, { recursive: true });

  // Replaces the published Alliage packages by the local ones, including the transitive ones
  const manifestPath = path.join(appDir, 'package.json');
  const manifest = readJson(manifestPath);
  for (const field of ['dependencies', 'devDependencies']) {
    for (const name of Object.keys(manifest[field] ?? {})) {
      if (tarballs[name]) manifest[field][name] = tarballs[name];
    }
  }
  manifest.overrides = tarballs;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  for (const lockfile of ['yarn.lock', 'package-lock.json']) {
    fs.rmSync(path.join(appDir, lockfile), { force: true });
  }

  run('npm', ['install', '--no-audit', '--no-fund'], appDir);
  const { packages } = readJson(path.join(appDir, 'package-lock.json'));
  const published = Object.entries(packages)
    .filter(
      ([name, { resolved }]) =>
        /(^|\/)node_modules\/@alliage\/[^/]+$/.test(name) && !resolved?.startsWith('file:'),
    )
    .map(([name]) => name);
  if (published.length > 0) {
    throw new Error(
      `Some Alliage packages do not come from this repository: ${published.join(', ')}`,
    );
  }
  for (const script of SCRIPTS) {
    if (manifest.scripts?.[script]) run('npm', ['run', script], appDir);
  }
}

fs.rmSync(workDir, { recursive: true, force: true });
console.log(`\nAll the distributions work with the local packages: ${dists.join(', ')}`);
