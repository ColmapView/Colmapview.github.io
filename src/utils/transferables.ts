/**
 * Whole-buffer ownership guards for zero-copy `postMessage` transfers.
 *
 * A TypedArray view is safe to transfer via `postMessage(msg, [view.buffer])`
 * only when it is backed by a standard `ArrayBuffer` (not a `SharedArrayBuffer`)
 * and spans the entire buffer (`byteOffset === 0 && byteLength === buffer.byteLength`).
 */

export function isTransferableWholeBuffer(view: ArrayBufferView): boolean {
  return (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  );
}

/**
 * Ensure `view` owns a standalone transferable `ArrayBuffer` and add that
 * buffer to `transferSet`. Returns `view` unchanged when it already owns its
 * whole buffer; otherwise copies just the visible slice into a fresh buffer.
 */
export function ensureOwnTransferable<T extends ArrayBufferView>(
  view: T,
  transferSet: Set<ArrayBuffer>,
): T {
  if (isTransferableWholeBuffer(view)) {
    transferSet.add(view.buffer as ArrayBuffer);
    return view;
  }
  const sliced = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
  const ownedBuffer = sliced instanceof ArrayBuffer
    ? sliced
    : (() => {
        const copy = new Uint8Array(view.byteLength);
        copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
        return copy.buffer;
      })();
  transferSet.add(ownedBuffer);
  const Ctor = view.constructor as new (buffer: ArrayBuffer) => T;
  return new Ctor(ownedBuffer);
}

/**
 * Add `view.buffer` to `transferSet` only when the caller declares ownership
 * and `view` satisfies the whole-buffer transfer guard.
 */
export function addTransferableIfOwned(
  view: ArrayBufferView | null | undefined,
  owned: boolean,
  transferSet: Set<ArrayBuffer>,
): void {
  if (owned && view && isTransferableWholeBuffer(view)) {
    transferSet.add(view.buffer as ArrayBuffer);
  }
}
