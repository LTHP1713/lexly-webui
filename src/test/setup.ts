import '@testing-library/jest-dom/vitest';
import { File as NodeFile } from 'node:buffer';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './server';

// Each route test re-imports the whole app (`renderApp`), which is slow when every worker is busy;
// the default 1 s for `findBy*` made full runs flaky.
configure({ asyncUtilTimeout: 5000 });

/**
 * Node 26's built-in fetch (undici) looks up the *global* `File` when Node's `FormData` wraps a
 * Blob (`append`/`set`) and when it parses a multipart body (`formData()`), and only accepts its
 * own. The jsdom environment makes the global `File` jsdom's, so uploads reached MSW empty and
 * `request.formData()` threw. Put Node's `File` back for just those calls; everything else keeps
 * jsdom's classes, which Vitest's fetch compat layer needs (it turns jsdom FormData into Node's).
 */
const jsdomFile = globalThis.File;
// Calls can overlap (a parse still reading its body while another starts), so count them and
// put jsdom's File back only when the last one ends; restoring a saved value would leave Node's
// File in place for good when the calls finish out of order.
let nodeFileUsers = 0;

function releaseNodeFile() {
  nodeFileUsers -= 1;
  if (nodeFileUsers === 0) globalThis.File = jsdomFile;
}

function withNodeFile<T>(run: () => T): T {
  nodeFileUsers += 1;
  globalThis.File = NodeFile as unknown as typeof File;
  try {
    const result = run();
    if (result instanceof Promise) {
      // The parse ends after the body is read: keep Node's File until then.
      return result.finally(releaseNodeFile) as T;
    }
    releaseNodeFile();
    return result;
  } catch (error) {
    releaseNodeFile();
    throw error;
  }
}

/** Wraps `name` on the prototype in `proto`'s chain that defines it. */
function wrapWithNodeFile(proto: object, name: string) {
  let owner: object | null = proto;
  while (owner && !Object.prototype.hasOwnProperty.call(owner, name)) owner = Object.getPrototypeOf(owner);
  if (!owner) return;
  const original = (owner as Record<string, (...args: unknown[]) => unknown>)[name];
  Object.defineProperty(owner, name, {
    configurable: true,
    writable: true,
    value(this: unknown, ...args: unknown[]) {
      return withNodeFile(() => original.apply(this, args));
    },
  });
}

// Node's FormData class isn't exported; a parsed body is an instance of it.
const NodeFormData = (await new Response(new URLSearchParams('a=1')).formData()).constructor;
wrapWithNodeFile(NodeFormData.prototype, 'append');
wrapWithNodeFile(NodeFormData.prototype, 'set');
wrapWithNodeFile(Request.prototype, 'formData');
wrapWithNodeFile(Response.prototype, 'formData');

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
});
afterAll(() => server.close());

// jsdom has no <dialog> methods; ConfirmDialog relies on them.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
}
