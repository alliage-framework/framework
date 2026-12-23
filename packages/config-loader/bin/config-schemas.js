#!/usr/bin/env node

// Run by a module after its build: `alliage-config-schemas`, from the package directory
import { writeConfigSchemas } from '../dist/index.js';

for (const filePath of await writeConfigSchemas(process.cwd())) {
  console.log(`Wrote ${filePath}`);
}
