'use client';

import { useState } from 'react';

const COMMANDS = [
  { id: 'py', label: 'PyPI', cmd: 'pip install polaris-guard' },
  { id: 'npm', label: 'npm', cmd: 'npm install @polarisone/guard' },
] as const;

export default function SdkInstallStrip() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copy(id: string, cmd: string) {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1800);
    } catch {
      setCopiedId(null);
    }
  }

  return (
    <div className="po-sdk-strip" aria-label="SDK installation commands">
      {COMMANDS.map((item) => {
        const isCopied = copiedId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`po-sdk-pill po-mono${isCopied ? ' is-copied' : ''}`}
            onClick={() => void copy(item.id, item.cmd)}
            aria-label={`Copy ${item.cmd}`}
          >
            <span className="po-sdk-prefix" aria-hidden="true">
              $
            </span>
            <span>{item.cmd}</span>
            <span className="po-sdk-status">{isCopied ? 'Copied' : 'Copy'}</span>
          </button>
        );
      })}
      <a className="po-sdk-spec po-mono" href="/polaris-openapi.json">
        OpenAPI / MCP Spec →
      </a>
    </div>
  );
}
