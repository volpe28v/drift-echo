import vm from 'node:vm';

// A page for the scripts under test: a global of its own, with what is in `given` on it. Node makes every name that a
// script looks up on an ordinary `vm` context pass through the object it was made from, `Math` and the script's own
// functions as well, which takes over a hundred times as long. This one is a plain global. `given` is copied on to it, so
// what is changed there later has to be changed on the page that is returned.
export function createContext(given = {}) {
  const page = vm.createContext(vm.constants.DONT_CONTEXTIFY);
  return Object.defineProperties(page, Object.getOwnPropertyDescriptors(given));
}
export const runInContext = vm.runInContext;
export const runInNewContext = (source, given) => vm.runInContext(source, createContext(given));
