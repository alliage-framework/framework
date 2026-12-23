#!/usr/bin/env node

import path from 'path';

import yargs from 'yargs';

import { createApp, Options } from './create-app';

async function main() {
  const { $0, _, ...parsedArgs } = yargs(process.argv.slice(2))
    .scriptName('create-alliage-app')
    .command(
      '$0 <dist> <directory>',
      'Create an Alliage app from a given distribution',
      (builder: yargs.Argv) => {
        builder
          .positional('dist', {
            type: 'string',
            describe: 'The distribution to install',
          })
          .positional('directory', {
            type: 'string',
            describe: "The project's directory",
          })
          .option('repoUrl', {
            type: 'string',
            describe: 'Git repository containing the distributions',
            default: 'https://github.com/alliage-framework/framework.git',
          })
          .option('branch', {
            type: 'string',
            describe: 'Branch of the repository to use',
            default: 'beta',
          })
          .option('distsPath', {
            type: 'string',
            describe: 'Directory of the repository containing the distributions',
            default: 'dists',
          })
          .option('tempDir', {
            type: 'string',
            describe:
              "Directory in which the repository is temporarily cloned (a new one in the system's temporary directory by default)",
          })
          .option('install', {
            type: 'boolean',
            describe: 'Install the dependencies (use --no-install to skip it)',
            default: true,
          });
      },
    )
    .help()
    .parseSync();

  const options = parsedArgs as unknown as Options;
  console.log(`⚙️  Installing "${options.dist}" distribution...`);

  await createApp(options);

  console.log(
    `✅ Your project has been successfully created in ${path.resolve(options.directory)}`,
  );
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
