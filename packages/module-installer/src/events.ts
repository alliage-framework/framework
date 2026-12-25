import { z } from 'zod';

import { defineEvent } from '@alliage/lifecycle';

import { Manifest } from './schemas/manifest.js';

export interface InstallationPhasesInitEventPayload {
  availablePhases: string[];
  defaultPhases: string[];
  env: string;
}

export class InstallationPhasesInitEvent extends defineEvent<InstallationPhasesInitEventPayload>()(
  '@module-installer/EVENTS/BEFORE_COPY_ALL',
  {
    writable: ['availablePhases', 'defaultPhases'],
    frozen: ['availablePhases', 'defaultPhases'],
  },
) {}

export interface InstallationPhaseEventPayload {
  moduleName: string;
  modulePath: string;
  packageInfo: Record<string, unknown>;
  manifest: Manifest;
  currentPhase: string;
  nextPhases: string[];
  env: string;
}

export class InstallationPhaseStartEvent extends defineEvent<InstallationPhaseEventPayload>()(
  '@module-installer/EVENTS/PHASE_START',
  {
    writable: ['manifest', 'currentPhase', 'nextPhases'],
    frozen: ['packageInfo', 'manifest', 'nextPhases'],
  },
) {}

export class InstallationPhaseEndEvent extends defineEvent<InstallationPhaseEventPayload>()(
  '@module-installer/EVENTS/PHASE_END',
  { frozen: ['packageInfo', 'manifest', 'nextPhases'] },
) {}

export interface ModuleUninstalledEventPayload {
  /** The name the module was registered under */
  moduleName: string;
  env: string;
}

export class ModuleUninstalledEvent extends defineEvent<ModuleUninstalledEventPayload>()(
  '@module-installer/EVENTS/UNINSTALLED',
) {}

export interface InstallationSchemaValidationEventPayload {
  moduleName: string;
  currentPhase: string;
  nextPhases: readonly string[];
  manifest: Manifest;
  extendedPropertiesSchemas: Record<string, z.ZodType>;
  env: string;
}

export class InstallationSchemaValidationEvent extends defineEvent<InstallationSchemaValidationEventPayload>()(
  '@module-installer/EVENTS/SCHEMA_VALIDATION',
  {
    writable: ['extendedPropertiesSchemas'],
    frozen: ['nextPhases', 'manifest', 'extendedPropertiesSchemas'],
  },
) {
  /**
   * @deprecated The name the setter had before it was generated from the field:
   * use `setExtendedPropertiesSchemas()`.
   */
  setExtendedPropertiesSchema(extendedPropertiesSchemas: Record<string, z.ZodType>) {
    return this.setExtendedPropertiesSchemas(extendedPropertiesSchemas);
  }
}
