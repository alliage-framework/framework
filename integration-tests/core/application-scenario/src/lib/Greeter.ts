export class Greeter {
  static instances = 0;

  constructor(private greeting: string) {
    Greeter.instances += 1;
  }

  greet(name: string) {
    return `${this.greeting} ${name}`;
  }
}
