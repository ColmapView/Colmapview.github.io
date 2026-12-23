export type DropRoutingAction = 'add' | 'replace' | 'cancel';

export interface DropRoutingRequest {
  title: string;
  message: string;
  addLabel?: string;
  replaceLabel?: string;
  cancelLabel?: string;
}

type DropRoutingHandler = (request: DropRoutingRequest) => Promise<DropRoutingAction>;

let dropRoutingHandler: DropRoutingHandler | null = null;

export function registerDropRoutingHandler(handler: DropRoutingHandler | null): void {
  dropRoutingHandler = handler;
}

export function requestDropRoutingChoice(request: DropRoutingRequest): Promise<DropRoutingAction> {
  if (dropRoutingHandler) {
    return dropRoutingHandler(request);
  }
  return Promise.resolve('cancel');
}
