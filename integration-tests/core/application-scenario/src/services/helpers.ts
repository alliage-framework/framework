// Matches the paths of config/services.yaml without declaring a service: imported and ignored
export function toJSON(value: unknown) {
  return `${JSON.stringify(value)}\n`;
}
