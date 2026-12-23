type TrainingTriggerHandler = () => void;

const listeners = new Set<TrainingTriggerHandler>();
let pendingRequest = false;

export function subscribeOpenAndStartTraining(cb: TrainingTriggerHandler): () => void {
  listeners.add(cb);
  if (pendingRequest) {
    pendingRequest = false;
    cb();
  }
  return () => {
    listeners.delete(cb);
  };
}

export function requestOpenAndStartTraining(): void {
  if (listeners.size === 0) {
    pendingRequest = true;
    return;
  }
  for (const listener of listeners) {
    listener();
  }
}

export function clearPendingTrainingTrigger(): void {
  pendingRequest = false;
}
