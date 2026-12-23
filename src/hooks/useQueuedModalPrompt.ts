import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export interface PendingModalPrompt<TRequest, TResult> {
  request: TRequest;
  resolve: (result: TResult) => void;
}

export interface UseQueuedModalPromptOptions<TRequest, TResult> {
  registerHandler: (handler: ((request: TRequest) => Promise<TResult>) | null) => void;
  cancelValue: TResult;
  openDialog: (handleKeyDown: (event: KeyboardEvent) => void) => () => void;
  getFocusableElements: (root: HTMLElement | null) => HTMLElement[];
}

export interface UseQueuedModalPromptResult<TRequest, TResult> {
  pending: PendingModalPrompt<TRequest, TResult> | null;
  dialogRef: RefObject<HTMLDivElement | null>;
  initialFocusRef: RefObject<HTMLButtonElement | null>;
  settle: (result: TResult) => void;
}

export function useQueuedModalPrompt<TRequest, TResult>({
  registerHandler,
  cancelValue,
  openDialog,
  getFocusableElements,
}: UseQueuedModalPromptOptions<TRequest, TResult>): UseQueuedModalPromptResult<TRequest, TResult> {
  const [pending, setPending] = useState<PendingModalPrompt<TRequest, TResult> | null>(null);
  const pendingRef = useRef<PendingModalPrompt<TRequest, TResult> | null>(null);
  const queueRef = useRef<PendingModalPrompt<TRequest, TResult>[]>([]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const initialFocusRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const cancelValueRef = useRef(cancelValue);

  useEffect(() => {
    cancelValueRef.current = cancelValue;
  }, [cancelValue]);

  const restoreFocus = useCallback(() => {
    const previousFocus = previousFocusRef.current;
    previousFocusRef.current = null;
    if (previousFocus?.isConnected) {
      previousFocus.focus();
    }
  }, []);

  const settle = useCallback((result: TResult) => {
    const current = pendingRef.current;
    if (!current) return;

    current.resolve(result);
    const next = queueRef.current.shift() ?? null;
    pendingRef.current = next;
    setPending(next);
    if (!next) {
      restoreFocus();
    }
  }, [restoreFocus]);

  const showPrompt = useCallback((request: TRequest) => (
    new Promise<TResult>((resolve) => {
      const next: PendingModalPrompt<TRequest, TResult> = { request, resolve };
      if (pendingRef.current) {
        queueRef.current.push(next);
        return;
      }

      pendingRef.current = next;
      setPending(next);
    })
  ), []);

  useEffect(() => {
    registerHandler(showPrompt);

    return () => {
      registerHandler(null);
      pendingRef.current?.resolve(cancelValueRef.current);
      for (const queued of queueRef.current) {
        queued.resolve(cancelValueRef.current);
      }
      pendingRef.current = null;
      queueRef.current = [];
      restoreFocus();
    };
  }, [registerHandler, showPrompt, restoreFocus]);

  useEffect(() => {
    if (!pending) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        settle(cancelValueRef.current);
        return;
      }

      if (event.key !== 'Tab') return;

      const focusable = getFocusableElements(dialogRef.current);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;

      if (event.shiftKey && activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    return openDialog(handleKeyDown);
  }, [pending, settle, openDialog, getFocusableElements]);

  useEffect(() => {
    if (!pending) return;
    if (!previousFocusRef.current && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
    initialFocusRef.current?.focus();
  }, [pending]);

  return { pending, dialogRef, initialFocusRef, settle };
}
