import { lstatSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { PolarisSyncError } from './errors.ts';

export function resolveRepoRoot(repoRoot: string): string {
  const resolved = resolve(repoRoot);
  try {
    return realpathSync(resolved);
  } catch {
    throw new PolarisSyncError(`Repository root does not exist: ${repoRoot}`);
  }
}

export function isInsideRoot(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function rejectSymlinkSegment(path: string, label: string): void {
  try {
    if (lstatSync(path).isSymbolicLink()) {
      throw new PolarisSyncError(`${label} must not traverse a symbolic link.`);
    }
  } catch (error) {
    if (error instanceof PolarisSyncError) throw error;
  }
}

export function containPath(root: string, requested: string, label: string): string {
  if (requested.includes('\0')) {
    throw new PolarisSyncError(`${label} contains an invalid path.`);
  }
  const resolved = resolve(root, requested);
  if (!isInsideRoot(root, resolved)) {
    throw new PolarisSyncError(`${label} must stay inside the repository root.`);
  }
  try {
    const real = realpathSync(resolved);
    if (!isInsideRoot(root, real)) {
      throw new PolarisSyncError(`${label} resolves outside the repository root.`);
    }
    return real;
  } catch (error) {
    if (error instanceof PolarisSyncError) throw error;
    rejectSymlinkSegment(resolved, label);
    let current = dirname(resolved);
    while (true) {
      rejectSymlinkSegment(current, label);
      try {
        const realAncestor = realpathSync(current);
        if (!isInsideRoot(root, realAncestor)) {
          throw new PolarisSyncError(`${label} resolves outside the repository root.`);
        }
        return resolved;
      } catch (ancestorError) {
        if (ancestorError instanceof PolarisSyncError) throw ancestorError;
        const parent = dirname(current);
        if (parent === current) {
          throw new PolarisSyncError(`${label} must stay inside the repository root.`);
        }
        current = parent;
      }
    }
  }
}

export function assertReadableFileInsideRoot(root: string, filePath: string): string {
  const real = containPath(root, filePath, 'Scanned file');
  const stat = lstatSync(real);
  if (stat.isSymbolicLink()) {
    const target = realpathSync(real);
    if (!isInsideRoot(root, target)) {
      throw new PolarisSyncError('Refusing to follow a symlink that escapes the repository root.');
    }
    return target;
  }
  return real;
}
