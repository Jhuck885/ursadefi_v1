const MAX_REMOTE_CHARS = 500;

export function sanitizeRemoteText(value: string, max = MAX_REMOTE_CHARS): string {
  const stripped = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const escaped = stripped
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, "'")
    .replace(/\$/g, '&#36;')
    .replace(/\|/g, '&#124;');
  const collapsed = escaped.replace(/\n{3,}/g, '\n\n').trim();
  if (collapsed.length <= max) return collapsed;
  return `${collapsed.slice(0, max - 1)}…`;
}

export function sanitizePathToken(value: string): string {
  return value.replace(/[^A-Za-z0-9._/@+-]/g, '_').slice(0, 200);
}
