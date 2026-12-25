type MediaEvictionHandler = (targets: string[]) => void;

let handler: MediaEvictionHandler | null = null;
let zipMaskHandler: MediaEvictionHandler | null = null;

export function registerMediaEvictionHandler(next: MediaEvictionHandler | null): void {
  handler = next;
}

export function notifyMediaEviction(targets: string[]): void {
  handler?.(targets);
}

export function registerZipMaskEvictionHandler(next: MediaEvictionHandler | null): void {
  zipMaskHandler = next;
}

export function notifyZipMaskEviction(names: string[]): void {
  zipMaskHandler?.(names);
}
