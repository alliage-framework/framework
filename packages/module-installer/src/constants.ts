export enum INSTALLATION_PHASES {
  DEPENDENCIES = 'dependencies',
  PROCEDURES = 'procedures',
  REGISTRATION = 'registration',
}

/** What the manifest validation event gives as current phase when a module is removed */
export const REMOVAL_PHASE = 'removal';
