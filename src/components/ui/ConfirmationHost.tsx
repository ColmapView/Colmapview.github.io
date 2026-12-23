import { useId } from 'react';
import { createPortal } from 'react-dom';
import { useQueuedModalPrompt } from '../../hooks/useQueuedModalPrompt';
import { getButtonClass } from '../../theme';
import {
  registerConfirmationHandler,
  type ConfirmationRequest,
} from '../../utils/confirmation';
import {
  getConfirmationDialogClass,
  getConfirmationDialogStyle,
  getConfirmationOverlayStyle,
} from './confirmationHostPolicy';
import { getModalDialogFocusableElements, openModalDialog } from './modalDialogShellPolicy';

export function ConfirmationHost() {
  const titleId = useId();
  const messageId = useId();
  const { pending, dialogRef, initialFocusRef: cancelButtonRef, settle } = useQueuedModalPrompt<
    ConfirmationRequest,
    boolean
  >({
    registerHandler: registerConfirmationHandler,
    cancelValue: false,
    openDialog: openModalDialog,
    getFocusableElements: getModalDialogFocusableElements,
  });

  if (!pending) return null;

  const { request } = pending;
  const confirmVariant = request.tone === 'danger' ? 'danger' : 'primary';

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center bg-ds-void/60 px-4"
      style={getConfirmationOverlayStyle()}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          settle(false);
        }
      }}
    >
      <div
        ref={dialogRef}
        className={getConfirmationDialogClass(request.size)}
        style={getConfirmationDialogStyle(request.size)}
      >
        <h3 id={titleId} className="m-0 text-ds-primary text-base font-semibold mb-2">
          {request.title}
        </h3>
        <p id={messageId} className="text-ds-secondary text-sm whitespace-pre-line mb-5">
          {request.message}
        </p>
        <div className="flex justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            className={getButtonClass('ghost', 'lg')}
            onClick={() => settle(false)}
          >
            {request.cancelLabel ?? 'Cancel'}
          </button>
          <button
            type="button"
            className={getButtonClass(confirmVariant, 'lg')}
            onClick={() => settle(true)}
          >
            {request.confirmLabel ?? 'Continue'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
