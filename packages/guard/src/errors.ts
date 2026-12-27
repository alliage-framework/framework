export class UnknownGuardError extends Error {
  constructor(guard: string, controller: string) {
    super(
      `The guard "${guard}" required by "${controller}" is not a service. Please register it, with @Service or in a module`,
    );
  }
}
