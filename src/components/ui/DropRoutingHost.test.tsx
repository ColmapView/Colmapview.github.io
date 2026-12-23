import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DropRoutingHost } from './DropRoutingHost';
import {
  registerDropRoutingHandler,
  requestDropRoutingChoice,
  type DropRoutingAction,
} from '../../utils/dropRoutingChoice';

afterEach(() => {
  cleanup();
  registerDropRoutingHandler(null);
});

describe('DropRoutingHost', () => {
  it('resolves cancel when no handler is registered', async () => {
    await expect(
      requestDropRoutingChoice({
        title: 'Add media?',
        message: 'No host mounted.',
      }),
    ).resolves.toBe('cancel');
  });

  it('renders accessible dialog with three actions and resolves add/replace/cancel', async () => {
    render(<DropRoutingHost />);

    let first!: Promise<DropRoutingAction>;
    await act(async () => {
      first = requestDropRoutingChoice({
        title: 'Incoming photos',
        message: 'Choose how to open these files.',
      });
    });

    const dialog = await screen.findByTestId('drop-routing-dialog');
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('drop-routing-add-btn')).toHaveTextContent('Add to current scene');
    expect(screen.getByTestId('drop-routing-replace-btn')).toHaveTextContent('Open as new scene');
    expect(screen.getByTestId('drop-routing-cancel-btn')).toHaveTextContent('Cancel');

    fireEvent.click(screen.getByTestId('drop-routing-add-btn'));
    await expect(first).resolves.toBe('add');

    let second!: Promise<DropRoutingAction>;
    await act(async () => {
      second = requestDropRoutingChoice({
        title: 'Incoming video',
        message: 'Choose how to open this video.',
        addLabel: 'Append video',
        replaceLabel: 'Replace scene',
        cancelLabel: 'Dismiss',
      });
    });

    expect(await screen.findByTestId('drop-routing-replace-btn')).toHaveTextContent('Replace scene');
    expect(screen.getByTestId('drop-routing-add-btn')).toHaveTextContent('Append video');
    expect(screen.getByTestId('drop-routing-cancel-btn')).toHaveTextContent('Dismiss');

    fireEvent.click(screen.getByTestId('drop-routing-replace-btn'));
    await expect(second).resolves.toBe('replace');

    let third!: Promise<DropRoutingAction>;
    await act(async () => {
      third = requestDropRoutingChoice({
        title: 'Cancel test',
        message: 'Clicking cancel dismisses.',
      });
    });

    fireEvent.click(await screen.findByTestId('drop-routing-cancel-btn'));
    await expect(third).resolves.toBe('cancel');
  });

  it('resolves cancel on Escape and backdrop mouseDown only', async () => {
    render(<DropRoutingHost />);

    let first!: Promise<DropRoutingAction>;
    await act(async () => {
      first = requestDropRoutingChoice({
        title: 'Escape test',
        message: 'Press escape.',
      });
    });

    const dialog = await screen.findByTestId('drop-routing-dialog');
    fireEvent.mouseDown(screen.getByText('Escape test'));
    expect(screen.getByTestId('drop-routing-dialog')).toBe(dialog);

    fireEvent.keyDown(document, { key: 'Escape' });
    await expect(first).resolves.toBe('cancel');

    let second!: Promise<DropRoutingAction>;
    await act(async () => {
      second = requestDropRoutingChoice({
        title: 'Backdrop test',
        message: 'Click backdrop.',
      });
    });

    fireEvent.mouseDown(await screen.findByTestId('drop-routing-dialog'));
    await expect(second).resolves.toBe('cancel');
  });

  it('traps tab focus and restores prior focus on settle', async () => {
    render(
      <>
        <button type="button">Launcher</button>
        <DropRoutingHost />
      </>,
    );

    const launcher = screen.getByRole('button', { name: 'Launcher' });
    launcher.focus();

    let choice!: Promise<DropRoutingAction>;
    await act(async () => {
      choice = requestDropRoutingChoice({
        title: 'Focus trap',
        message: 'Cycle through buttons.',
      });
    });

    const cancelBtn = await screen.findByTestId('drop-routing-cancel-btn');
    const addBtn = screen.getByTestId('drop-routing-add-btn');
    await waitFor(() => expect(cancelBtn).toHaveFocus());

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(addBtn).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(cancelBtn).toHaveFocus();

    fireEvent.click(cancelBtn);
    await expect(choice).resolves.toBe('cancel');
    await waitFor(() => expect(launcher).toHaveFocus());
  });

  it('queues sequential requests in order and cancels remaining on unmount', async () => {
    const { unmount } = render(<DropRoutingHost />);

    let first!: Promise<DropRoutingAction>;
    let second!: Promise<DropRoutingAction>;
    let third!: Promise<DropRoutingAction>;
    await act(async () => {
      first = requestDropRoutingChoice({ title: 'First', message: 'One' });
      second = requestDropRoutingChoice({ title: 'Second', message: 'Two' });
      third = requestDropRoutingChoice({ title: 'Third', message: 'Three' });
    });

    expect(await screen.findByText('First')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('drop-routing-add-btn'));
    await expect(first).resolves.toBe('add');

    expect(await screen.findByText('Second')).toBeInTheDocument();
    unmount();

    await expect(second).resolves.toBe('cancel');
    await expect(third).resolves.toBe('cancel');
  });
});
