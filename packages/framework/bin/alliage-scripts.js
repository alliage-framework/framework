#!/usr/bin/env node

// What the `alliage-scripts` command runs. It is a file of its own rather than the compiled
// script so that it exists before the package is built: a package manager links the commands
// of a package when it installs it, and warns about each one whose file is missing
import { execute } from '../dist/scripts/index.js';

execute();
