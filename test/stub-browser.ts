// Minimal browser globals for unit tests that import UI modules (the DHIS2 runtime reads localStorage at import time).
const mem = new Map<string, string>()
const g = globalThis as any
if (!g.localStorage) g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear() }
if (!g.window) g.window = g
export {}
