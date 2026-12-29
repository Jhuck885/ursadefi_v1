import { useId } from 'react';

type Props = {
  size?: number;
  className?: string;
};

/** Bespoke Polaris One North-Star astrolabe geometric mark. */
export default function PolarisLogo({ size = 26, className }: Props) {
  const uid = useId().replace(/:/g, '');
  const bgId = `po-logo-bg-${uid}`;
  const northId = `po-logo-north-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={bgId} x1="16" y1="1" x2="16" y2="31" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#171a21" />
          <stop offset="100%" stopColor="#090a0d" />
        </linearGradient>
        <linearGradient id={northId} x1="16" y1="4.4" x2="19.5" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fb923c" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>

      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7.5"
        fill={`url(#${bgId})`}
        stroke="#ffffff"
        strokeOpacity="0.14"
        strokeWidth="1"
      />

      <g stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1.15" strokeLinecap="round">
        <path d="M 19.6 7.5 A 9.2 9.2 0 0 1 24.5 12.4" />
        <path d="M 24.5 19.6 A 9.2 9.2 0 0 1 19.6 24.5" />
        <path d="M 12.4 24.5 A 9.2 9.2 0 0 1 7.5 19.6" />
        <path d="M 7.5 12.4 A 9.2 9.2 0 0 1 12.4 7.5" />
      </g>

      <polygon points="16,16 18.7,13.3 26.8,16" fill="#f7f8f8" />
      <polygon points="16,16 26.8,16 18.7,18.7" fill="#9aa0a9" />

      <polygon points="16,16 18.7,18.7 16,26.8" fill="#d4d8df" />
      <polygon points="16,16 16,26.8 13.3,18.7" fill="#9aa0a9" />

      <polygon points="16,16 13.3,18.7 5.2,16" fill="#d4d8df" />
      <polygon points="16,16 5.2,16 13.3,13.3" fill="#f7f8f8" />

      <polygon points="16,16 13.3,13.3 16,4.4" fill="#fb923c" />
      <polygon points="16,16 16,4.4 18.7,13.3" fill={`url(#${northId})`} />

      <circle cx="16" cy="16" r="1.75" fill="#090a0d" />
      <circle cx="16" cy="16" r="0.85" fill="#f7f8f8" />
    </svg>
  );
}
