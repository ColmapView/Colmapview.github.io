export interface SfmTriggerOptions {
  readonly chainTraining?: boolean;
}

type SfmTriggerHandler = (options?: SfmTriggerOptions) => void;

let sfmTriggerHandler: SfmTriggerHandler | null = null;
let pendingRequest: { options?: SfmTriggerOptions } | null = null;

export function registerSfmTrigger(handler: SfmTriggerHandler | null): void {
  sfmTriggerHandler = handler;
  if (handler && pendingRequest) {
    const req = pendingRequest;
    pendingRequest = null;
    handler(req.options);
  }
}

export function requestOpenAndStartSfm(options?: SfmTriggerOptions): void {
  if (sfmTriggerHandler) {
    sfmTriggerHandler(options);
  } else {
    pendingRequest = { options };
  }
}

export function clearPendingSfmTrigger(): void {
  pendingRequest = null;
}
