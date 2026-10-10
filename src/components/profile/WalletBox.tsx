import Avatar from './Avatar';

/** The connected-wallet box at the top of the dashboard sidebar. */
export default function WalletBox({ avatar, shortAddress }: { avatar: unknown; shortAddress: string | null }) {
  return (
    <div data-testid="wallet-box">
      <Avatar id={avatar} size={40} />
      {shortAddress && (
        <div className="mt-2 text-xs text-emerald-400 flex items-center gap-1">● Connected {shortAddress}</div>
      )}
    </div>
  );
}
