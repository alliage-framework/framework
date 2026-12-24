import { AbstractPlugin } from './AbstractPlugin.js';

export class Registry {
  constructor(private plugins: AbstractPlugin[]) {}

  getPluginNames() {
    return this.plugins.map((plugin) => plugin.getName()).sort();
  }
}
