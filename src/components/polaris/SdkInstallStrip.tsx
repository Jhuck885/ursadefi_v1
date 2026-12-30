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
      <a
        href="https://god.gw.postman.com/run-collection/44607616-3e789d1f-9982-48ca-b393-c32cc04636bb?action=collection%2Ffork&source=rip_markdown&collection-url=entityId%3D44607616-3e789d1f-9982-48ca-b393-c32cc04636bb%26entityType%3Dcollection%26workspaceId%3D4ab9f34c-0739-47fa-b589-10fd8be4a665"
        target="_blank"
        rel="noopener noreferrer"
        style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 0 }}
        aria-label="Run PolarisOne Sandbox in Postman"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://run.pstmn.io/button.svg"
          alt="Run In Postman"
          width={128}
          height={32}
          style={{ width: 128, height: 32, display: 'block' }}
        />
      </a>
    </div>
  );
}
