/**
 * The one Node module the test setup imports (`setup.ts`: Node's own `File`). The app's tsconfig
 * has no Node types on purpose, so declare just this instead of pulling them all in.
 */
declare module 'node:buffer' {
  export const File: typeof globalThis.File;
}
