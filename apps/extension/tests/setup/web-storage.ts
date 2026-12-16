// Node >= 25 ships a native `localStorage` / `sessionStorage` getter on
// globalThis that returns undefined unless `--localstorage-file` is passed,
// shadowing jsdom's Storage. Restore jsdom's implementation when that happens.
// No-op on Node 22 (CI), where jsdom's Storage is already exposed.
type JsdomGlobal = { jsdom?: { window: Window } };
const jsdomWindow = (globalThis as unknown as JsdomGlobal).jsdom?.window;
for (const key of ['localStorage', 'sessionStorage'] as const) {
  if (globalThis[key] !== undefined) continue;
  const storage = jsdomWindow?.[key];
  if (!storage) continue;
  Object.defineProperty(globalThis, key, {
    configurable: true,
    enumerable: true,
    value: storage,
  });
}
