/** Tiny in-process hook so HTTP auth can tell the realtime layer a session ended. */
export interface LogoutEvent {
  userId: string;
  sessionId: string;
}

export class AuthEvents {
  private readonly logoutListeners = new Set<(e: LogoutEvent) => void>();

  onLogout(listener: (e: LogoutEvent) => void): () => void {
    this.logoutListeners.add(listener);
    return () => {
      this.logoutListeners.delete(listener);
    };
  }

  emitLogout(e: LogoutEvent): void {
    for (const l of this.logoutListeners) l(e);
  }
}
