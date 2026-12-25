import { useId, type ReactNode } from 'react';
import { CloseIcon } from '../../icons';
import { modalStyles, panelStyles, Z_INDEX } from '../../theme';
import { ModalDialogShell } from '../ui/ModalDialogShell';
import './upload.css';

export function UploadDialog({ isOpen, onClose, title, closeLabel, headerActions, children }: {
  isOpen: boolean; onClose: () => void; title: ReactNode; closeLabel: string;
  headerActions?: ReactNode; children: ReactNode;
}) {
  const id = useId();
  return <ModalDialogShell isOpen={isOpen} onClose={onClose} ariaLabelledBy={id}
    overlayClassName={`${panelStyles.overlay} p-4`} overlayStyle={{ zIndex: Z_INDEX.modalOverlay }}
    panelClassName={`${panelStyles.dialog} w-full publication-dialog overflow-hidden`} panelStyle={{ maxHeight: '90dvh' }} closeOnBackdrop={false}>
    <header className={`${modalStyles.popupHeader} publication-header flex-shrink-0`}>
      <h2 id={id} className={`${modalStyles.toolHeaderTitle} publication-title`}>{title}</h2>
      {headerActions && <div className="publication-header-actions">{headerActions}</div>}
      <button type="button" className={`${modalStyles.toolHeaderClose} publication-header-close`} onClick={onClose} aria-label={closeLabel}>
        <CloseIcon className="w-3.5 h-3.5" />
      </button>
    </header>
    <div className={`${panelStyles.scrollBody} publication-body text-sm text-ds-primary`}>{children}</div>
  </ModalDialogShell>;
}

export function UploadLayout({ completed = false, children }: { completed?: boolean; children: ReactNode }) {
  return <div className={`publication-layout${completed ? ' publication-layout-result' : ''}`}>{children}</div>;
}
