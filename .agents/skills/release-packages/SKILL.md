---
name: release-packages
description: Publish one or several release groups through the manual Release workflow — pre-flight checks, dry run, real run, and what to verify afterwards.
when-to-use:
  - Publishing new versions of packages to npm
  - Previewing what a release would contain
when-not-to-use:
  - Deploying the website — that is the manual Website workflow, see the website leaf
  - Changing which packages are released together — that is the release configuration in nx.json, see add-module
---

# Release packages

Read first: [releasing](/.agents/context/project/releasing.md),
[CI](/.agents/context/project/ci.md).

A release publishes to npm and pushes tags: it cannot be undone. An agent
prepares and previews it; **starting the real run is a human decision** unless
explicitly delegated.

## Steps

1. **Which groups?** `framework`, `core`, `web`, `rest-api`, `typescript`,
   `sandbox`, `create-app-cli`, `cache`, `guard`, `throttler`,
   `response-cache`, `queue`. A group is released whole. Release a group
   when one of its packages changed, **and** the groups whose packages need
   the change to work — a package's published range on another is
   `^<that package's current version>`, so releasing a dependent without its
   dependency publishes a range nobody can install.
2. **Pre-flight.**
   - The branch is `beta` (pre-release) or `main` (stable), CI is green on its
     head.
   - Each selected group has its previous tag (`git tag --list '<group>@*'`),
     otherwise the changelog step fails. Every group has one but a group
     added since the tags were imported, which needs a baseline tag first
     ([release groups](/.agents/context/project/releasing.md#release-groups)).
   - Each package of the release has its trusted publisher on npm
     ([trusted publishing](/.agents/context/project/releasing.md#trusted-publishing));
     `NPM_TOKEN` is only needed when the release holds a package that was
     never published.
   - The client id (a variable) and the private key (a secret) of the
     release app the release is pushed as are configured, and the rules of
     the branch let that app push without a pull request
     ([why](/.agents/context/project/ci.md#secrets-and-settings)). The dry
     run checks the credentials and that GitHub signs a commit made as the
     app; only a real run checks that the branch takes the push.
3. **Preview locally** (changes nothing):

   ```bash
   pnpm nx release prerelease --preid beta --groups=<a>,<b> --skip-publish --dry-run
   pnpm nx release publish --tag=beta --groups=<a>,<b> --dry-run
   ```

   In the second, every package is published once and with the tag of the
   branch: a `with tag "latest"` from `beta`, or more publications than
   packages, means the groups were not given
   ([why](/.agents/context/project/releasing.md#what-the-workflow-does)).

   Read the versions it would write and the changelog entries. "Version bump
   only … no code changes" for a package you expected to have changes means
   its commits are not `feat`/`fix` commits.
4. **Dry run on GitHub.** Actions → Release → Run workflow, on the branch,
   with the groups, the bump (`prerelease` for a beta) and *dry run* checked.
5. **Real run.** Same inputs, *dry run* unchecked. The workflow reruns the
   whole CI, commits `chore(release): publish [skip ci]`, tags, pushes, and
   publishes. Each run, dry or real, waits for the approval of the
   `production` environment by its reviewer before its release job starts:
   an agent leaves that approval to the maintainer. **The dry run does not
   push**: a refused push only shows in the real run, where it is harmless
   (nothing is pushed, nothing is published) and can be run again.
6. **Verify.**
   - `npm view @alliage/<package> dist-tags` shows the new version under
     `beta` (or `latest`).
   - The tags `<group>@<version>` exist on the release commit.
   - A published manifest has real ranges, not `workspace:^`:
     `npm view @alliage/<package>@<version> peerDependencies`.
7. **Follow-ups.**
   - Templates pin published versions: bump them when the release should
     reach new projects — [update-templates](/.agents/skills/update-templates/SKILL.md).
   - A release of `create-app-cli` is the only way its defaults reach users.
8. **If it fails midway** (versions committed and tagged, but not everything
   published): do not start a release again — a second run bumps the
   versions again, on top of versions nobody can install. Report which
   packages are on npm at the new version and which are not
   (`npm view @alliage/<package>@<version> version`), have the cause fixed
   (a 404 on the `PUT` of a publication is npm refusing the publisher: no
   trusted publisher on the package, or one whose repository, workflow file
   or environment differs, and no valid `NPM_TOKEN` to fall back to), then run the workflow with **publish only** checked: it builds
   and publishes the versions of the branch as they are, skips those npm
   already has, and versions, commits and tags nothing. The same inputs
   otherwise, a dry run first.

## Never

No `nx release` without `--dry-run` and no `npm publish` from a local machine;
no manual edit of `version` or `CHANGELOG.md`; no hand-made
`<group>@<version>` tag.
