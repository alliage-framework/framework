#!/usr/bin/env node
// Replaces the commit that was just made by the same commit made through the API of GitHub,
// as the release app: GitHub signs the commits an app makes that way, and the branch a release
// is pushed to only takes signed commits. Run by the post-commit hook of the Release workflow,
// before `nx release` tags and pushes. See .agents/context/project/ci.md.
//
// Nothing is changed on GitHub but objects no branch points to: the push stays the one of
// `nx release`, of the branch and its tags at once.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const {
  GITHUB_API_URL: api = 'https://api.github.com',
  GITHUB_REPOSITORY: repository,
  RELEASE_TOKEN: token,
} = process.env;

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

async function post(path, body) {
  const response = await fetch(`${api}/repos/${repository}/git/${path}`, {
    method: 'POST',
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status} to "${path}": ${result.message}`);
  }
  return result;
}

if (!repository || !token) {
  throw new Error('GITHUB_REPOSITORY and RELEASE_TOKEN are needed to sign the release commit');
}

const local = git('rev-parse', 'HEAD');
const parent = git('rev-parse', 'HEAD~1');
const localTree = git('rev-parse', 'HEAD^{tree}');
const parentTree = git('rev-parse', 'HEAD~1^{tree}');

// The files of the commit, as text: a release changes manifests and changelogs
const entries = git('diff', '--name-status', '--no-renames', parent, local)
  .split('\n')
  .filter((line) => line !== '')
  .map((line) => {
    const [status, path] = line.split('\t');
    return status === 'D'
      ? { path, mode: '100644', type: 'blob', sha: null }
      : {
          path,
          mode: git('ls-tree', local, '--', path).split(' ')[0],
          type: 'blob',
          content: readFileSync(path, 'utf8'),
        };
  });

const tree =
  entries.length === 0
    ? parentTree
    : (await post('trees', { base_tree: parentTree, tree: entries })).sha;
// The same content has the same id: anything else is a file that is not text, and a commit
// that would not be the one that was made
if (tree !== localTree) {
  throw new Error(`The tree GitHub made (${tree}) is not the one of the commit (${localTree})`);
}

// Without an author nor a committer: that is what makes it the commit of the app, and signed
const signed = await post('commits', {
  message: git('log', '-1', '--format=%B'),
  tree,
  parents: [parent],
});
if (!signed.verification?.verified) {
  throw new Error(`GitHub did not sign the commit: ${signed.verification?.reason}`);
}

git('fetch', '--quiet', 'origin', signed.sha);
if (git('rev-parse', `${signed.sha}^{tree}`) !== localTree || git('rev-parse', `${signed.sha}~1`) !== parent) {
  throw new Error(`The commit GitHub made (${signed.sha}) is not the one that was asked for`);
}
// Same tree: the index and the files are already those of the signed commit
git('reset', '--soft', signed.sha);
console.log(`Release commit ${local} replaced by ${signed.sha}, signed by GitHub`);
