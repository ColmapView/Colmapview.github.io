import { useId } from 'react';
import { createPortal } from 'react-dom';
import { useQueuedModalPrompt } from '../../hooks/useQueuedModalPrompt';
import { getButtonClass } from '../../theme';
import {
  registerDropRoutingHandler,
  type DropRoutingAction,
  type DropRoutingRequest,
} from '../../utils/dropRoutingChoice';
import {
  getConfirmationDialogClass,
  getConfirmationDialogStyle,
  getConfirmationOverlayStyle,
} from './confirmationHostPolicy';
import { getModalDialogFocusableElements, openModalDialog } from './modalDialogShellPolicy';

export function DropRoutingHost() {
  const titleId = useId();
  const messageId = useId();
  const { pending, dialogRef, initialFocusRef: cancelButtonRef, settle } = useQueuedModalPrompt<
    DropRoutingRequest,
    DropRoutingAction
  >({
    registerHandler: registerDropRoutingHandler,
    cancelValue: 'cancel',
    openDialog: openModalDialog,
    getFocusableElements: getModalDialogFocusableElements,
  });

  if (!pending) return null;

  const { request } = pending;

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center bg-ds-void/60 px-4"
      style={getConfirmationOverlayStyle()}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      data-testid="drop-routing-dialog"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          settle('cancel');
        }
      }}
    >
      <div
        ref={dialogRef}
        className={getConfirmationDialogClass('wide')}
        style={getConfirmationDialogStyle('wide')}
      >
        <h3 id={titleId} className="m-0 text-ds-primary text-base font-semibold mb-2">
          {request.title}
        </h3>
        <p id={messageId} className="text-ds-secondary text-sm whitespace-pre-line mb-5">
          {request.message}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            className={getButtonClass('ghost', 'lg')}
            data-testid="drop-routing-cancel-btn"
            onClick={() => settle('cancel')}
          >
            {request.cancelLabel ?? 'Cancel'}
          </button>
          <button
            type="button"
            className={getButtonClass('secondary', 'lg')}
            data-testid="drop-routing-replace-btn"
            onClick={() => settle('replace')}
          >
            {request.replaceLabel ?? 'Open as new scene'}
          </button>
          <button
            type="button"
            className={getButtonClass('primary', 'lg')}
            data-testid="drop-routing-add-btn"
            onClick={() => settle('add')}
          >
            {request.addLabel ?? 'Add to current scene'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
