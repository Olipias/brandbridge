declare const __dirname: string;
declare const process: { cwd(): string };

declare module 'node:assert/strict' {
  function ok(value: unknown, message?: string): asserts value;
  function equal<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
  const strictAssert: {
    ok: typeof ok;
    equal: typeof equal;
  };
  export default strictAssert;
}

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf-8'): string;
  export function existsSync(path: string): boolean;
  const fsModule: { readFileSync: typeof readFileSync; existsSync: typeof existsSync };
  export default fsModule;
}

declare module 'node:path' {
  export function resolve(...paths: string[]): string;
  export function join(...paths: string[]): string;
  const pathModule: { resolve: typeof resolve; join: typeof join };
  export default pathModule;
}

declare module 'node:test' {
  export function describe(name: string, fn: () => void): void;
  export function it(name: string, fn: () => void | Promise<void>): void;
}
