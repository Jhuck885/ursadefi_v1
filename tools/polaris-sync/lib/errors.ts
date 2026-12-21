export class PolarisSyncError extends Error {
  readonly exitCode: number;

  constructor(message: string, exitCode = 1) {
    super(message);
    this.name = 'PolarisSyncError';
    this.exitCode = exitCode;
  }
}
