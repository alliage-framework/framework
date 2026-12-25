import { AsyncLocalStorage } from 'node:async_hooks';

// What each state holds in one branch. One storage for the whole process, not one per
// container: a state is its own key, so two containers never read each other's values
const branches = new AsyncLocalStorage<Map<BranchState<unknown>, unknown>>();

/**
 * Runs `callback` in a new branch of the execution and returns what it returns.
 * The branch covers everything the callback starts, through every `await` and
 * callback. It begins with the states of the branch it is forked from, and
 * what is set inside never reaches that branch or the ones running beside it.
 */
export function fork<R>(callback: () => R): R {
  return branches.run(new Map(branches.getStore()), callback);
}

/**
 * A value that follows the execution instead of the object holding it: a
 * service stays a singleton and keeps in a `BranchState` what must differ
 * from one request, job or task to the other. Outside any branch it holds
 * one value for the whole process.
 */
export class BranchState<T> {
  constructor(private root: T) {}

  get(): T {
    const branch = branches.getStore();
    return branch?.has(this) ? (branch.get(this) as T) : this.root;
  }

  /**
   * Replaces the value for the current branch and the branches forked from it
   * afterwards. A branch shares its values with its forks until one of them
   * sets its own: give a new value rather than changing the current one.
   */
  set(value: T) {
    const branch = branches.getStore();
    if (branch) {
      branch.set(this, value);
    } else {
      this.root = value;
    }
  }
}
