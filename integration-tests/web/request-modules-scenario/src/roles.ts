import { defineRouteMetadata } from '@alliage/webserver';

/**
 * The roles an action is open to: what RoleGuard reads
 */
export const roles = defineRouteMetadata<string>();

export const Role = roles.decorate;
