/**
 * Canonical POSIX path relative to a mount's owning scene root:
 * no leading '/', no '.'/'..' segments, no backslashes, no NUL bytes.
 */
export type VfsPath = string & { readonly __brand: 'VfsPath' };
