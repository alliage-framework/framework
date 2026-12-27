import path from 'path';
import { promises as fs } from 'fs';
import { isDeepStrictEqual } from 'node:util';
import type { YAMLSeq } from 'yaml';
import { z } from 'zod';

import {
  AbstractInstallationProcedure,
  InstallationProcedureContext,
} from '../abstract-installation-procedure.js';
import { relativePath } from '../relative-path.js';
import { Manifest } from '../../schemas/manifest.js';
import { md5 } from '../../project.js';

export const YAML_MERGE_PROCEDURE_NAME = '@module-installer/INSTALLATION_PROCEDURE/YAML_MERGE';

const schema = z.record(
  relativePath.refine((filePath) => /\.ya?ml$/.test(filePath), 'Must be a YAML file'),
  z.record(z.string(), z.json()),
);

type Keys = (string | number)[];

/**
 * For each file, the MD5 of the fragment that was merged into it and the values it replaced,
 * with the keys leading to each one
 */
export type YamlMergeState = Record<string, { hash: string; replaced: [Keys, unknown][] }>;

const readFile = (file: string) => fs.readFile(file, 'utf8').catch(() => undefined);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const at = (value: unknown, keys: Keys) =>
  keys.reduce<unknown>((child, key) => (child as Record<string, unknown>)?.[key], value);

/**
 * Merges fragments into YAML files of the project, typically the configuration of another
 * module: what is missing is added, and what is there stays as it is written, comments included.
 */
export class YamlMergeInstallationProcedure extends AbstractInstallationProcedure<
  typeof schema,
  YamlMergeState
> {
  getName() {
    return 'mergeYaml';
  }

  getParamsSchema() {
    return schema;
  }

  async proceed(
    manifest: Manifest<{ mergeYaml?: z.infer<typeof schema> }>,
    _modulePath: string,
    { state: previous = {}, confirm }: InstallationProcedureContext<YamlMergeState>,
  ) {
    const fragments = manifest.installationProcedures.mergeYaml;
    if (!fragments) {
      return undefined;
    }
    const state: YamlMergeState = {};
    for (const [destination, fragment] of Object.entries(fragments)) {
      const hash = md5(JSON.stringify(fragment));
      const source = await readFile(path.resolve(destination));
      if (previous[destination]?.hash === hash) {
        // Already merged: what the file became since then is the user's choice
        state[destination] = previous[destination];
      } else if (source === undefined) {
        // Typically the configuration of a module that is not installed: tried again next time
        process.stdout.write(`Skip ${destination}: it does not exist\n`);
      } else {
        // Imported where it is used: the module is loaded in production, which merges nothing
        const { parseDocument } = await import('yaml');
        const document = parseDocument(source);
        const content: unknown = document.toJS();
        const replaced: [Keys, unknown][] = [];
        // Not told by comparing what is written with the source: the same content does not
        // always come back as it was written
        let changed = false;
        const set = (keys: Keys, value: unknown) => {
          document.setIn(keys, value);
          changed = true;
        };

        const merge = async (keys: string[], value: unknown) => {
          const current = at(content, keys);
          if (current === undefined || current === null) {
            set(keys, value);
          } else if (isObject(value) && isObject(current)) {
            for (const [key, child] of Object.entries(value)) {
              await merge([...keys, key], child);
            }
          } else if (Array.isArray(value) && Array.isArray(current)) {
            if (current.length === 0) {
              // Written `[]`: the items would be added on that single line
              (document.getIn(keys) as YAMLSeq).flow = false;
            }
            value
              .filter((item) => !current.some((existing) => isDeepStrictEqual(existing, item)))
              .forEach((item) => {
                document.addIn(keys, document.createNode(item));
                changed = true;
              });
          } else if (
            !isDeepStrictEqual(current, value) &&
            (await confirm(
              `Replace "${keys.join('.')}" in ${destination} (${JSON.stringify(current)}) with ${JSON.stringify(value)}?`,
            ))
          ) {
            set(keys, value);
            replaced.push([keys, current]);
          }
        };
        for (const [key, value] of Object.entries(fragment)) {
          await merge([key], value);
        }

        if (changed) {
          await fs.writeFile(path.resolve(destination), document.toString());
          process.stdout.write(`Update ${destination}\n`);
        }
        state[destination] = { hash, replaced };
      }
    }
    return state;
  }

  /**
   * Takes out of each file what is still as the fragment says, and puts back the values the
   * fragment replaced: nothing the user wrote since is touched.
   */
  async revert(
    manifest: Manifest<{ mergeYaml?: z.infer<typeof schema> }>,
    _modulePath: string,
    { state: previous = {} }: InstallationProcedureContext<YamlMergeState>,
  ) {
    for (const [destination, fragment] of Object.entries(
      manifest.installationProcedures.mergeYaml ?? {},
    )) {
      const source = await readFile(path.resolve(destination));
      if (source !== undefined) {
        const { parseDocument } = await import('yaml');
        const document = parseDocument(source);
        const content: unknown = document.toJS();
        const replaced = previous[destination]?.replaced ?? [];
        let changed = false;

        const unmerge = (keys: Keys, value: unknown) => {
          const current = at(content, keys);
          if (Array.isArray(value) && Array.isArray(current)) {
            // From the end: removing an item moves the following ones
            for (let index = current.length - 1; index >= 0; index--) {
              if (value.some((item) => isDeepStrictEqual(item, current[index]))) {
                document.deleteIn([...keys, index]);
                changed = true;
              }
            }
          } else if (isDeepStrictEqual(current, value)) {
            const original = replaced.find(([replacedKeys]) => isDeepStrictEqual(replacedKeys, keys));
            if (original) {
              document.setIn(keys, original[1]);
            } else {
              document.deleteIn(keys);
            }
            changed = true;
          } else if (isObject(value) && isObject(current)) {
            Object.entries(value).forEach(([key, child]) => unmerge([...keys, key], child));
          }
        };
        Object.entries(fragment).forEach(([key, value]) => unmerge([key], value));

        if (changed) {
          await fs.writeFile(path.resolve(destination), document.toString());
          process.stdout.write(`Update ${destination}\n`);
        }
      }
    }
  }
}
