// Undo and redo. A value never changes: each change gives a new value.

const LIMIT = 200;

export function history(first) {
  let [past, now, future] = [[], first, []];
  let group = null;
  return {
    get value() { return now; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    /** Changes with the same key, one after the other, are undone together. */
    change(value, key = null) {
      if (key === null || key !== group) past = [...past.slice(1 - LIMIT), now];
      [now, future, group] = [value, [], key];
    },
    /** Replaces the value without a step to undo. */
    replace(value) { now = value; },
    /** The next change starts a new step. */
    settle() { group = null; },
    undo() {
      if (past.length === 0) return;
      future = [now, ...future];
      now = past.pop();
      group = null;
    },
    redo() {
      if (future.length === 0) return;
      past.push(now);
      [now, ...future] = future;
      group = null;
    },
  };
}
