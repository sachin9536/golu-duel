import type { ConnectionStatus } from '../../state/reducer';

const TEXT: Record<Exclude<ConnectionStatus, 'connected'>, string> = {
  connecting: 'Connecting to the game server…',
  reconnecting: 'Connection lost — reconnecting. Your match is safe.',
  offline: 'You are offline. Your match is safe; we will reconnect automatically.',
};

export function ConnectionBanner({ status }: { status: ConnectionStatus }) {
  if (status === 'connected') return null;
  return (
    <div
      className={`conn-banner conn-banner--${status}`}
      role="status"
      data-testid="connection-banner"
      data-status={status}
    >
      <span className="conn-banner__dot" aria-hidden="true" />
      {TEXT[status]}
    </div>
  );
}
