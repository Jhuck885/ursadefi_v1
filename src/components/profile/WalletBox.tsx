import Avatar from './Avatar';

/** The connected-wallet box at the top of the dashboard sidebar: avatar, then the connected pill. */
export default function WalletBox({
  avatar,
  shortAddress,
  fullAddress,
}: {
  avatar: unknown;
  shortAddress: string | null;
  fullAddress?: string | null;
}) {
  return (
    <div data-testid="wallet-box">
      <Avatar id={avatar} size={40} />
      {shortAddress && (
        <div className="wallet-pill mt-3" title={fullAddress || undefined}>
          <span className="dot dot--success" aria-hidden="true" />
          <span>Connected</span>
          <span className="wallet-pill__addr">{shortAddress}</span>
        </div>
      )}
    </div>
  );
}
