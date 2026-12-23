export type RealtimeSocket = {
  readyState: number;
  OPEN: number;
  bufferedAmount?: number;
  send(data: string): void;
};

export type RealtimeBroadcastEvent = {
  type: string;
  projectId?: string | undefined;
  sessionId?: string | undefined;
  payload?: unknown;
};

export class RealtimeHub {
  private sockets = new Set<RealtimeSocket>();
  private projectSubscribers = new Map<string, Set<RealtimeSocket>>();

  register(socket: RealtimeSocket): () => void {
    this.sockets.add(socket);
    return () => {
      this.unregister(socket);
    };
  }

  unregister(socket: RealtimeSocket): void {
    this.sockets.delete(socket);
    for (const [projectId, set] of this.projectSubscribers) {
      set.delete(socket);
      if (set.size === 0) this.projectSubscribers.delete(projectId);
    }
  }

  subscribeProject(projectId: string, socket: RealtimeSocket): void {
    if (!projectId) return;
    this.sockets.add(socket);
    const set = this.projectSubscribers.get(projectId) ?? new Set<RealtimeSocket>();
    set.add(socket);
    this.projectSubscribers.set(projectId, set);
  }

  unsubscribeProject(projectId: string, socket: RealtimeSocket): void {
    const set = this.projectSubscribers.get(projectId);
    if (!set) return;
    set.delete(socket);
    if (set.size === 0) this.projectSubscribers.delete(projectId);
  }

  send(socket: RealtimeSocket, event: RealtimeBroadcastEvent): void {
    if (socket.readyState !== socket.OPEN) return;
    try {
      socket.send(JSON.stringify(event));
    } catch {
      // Socket closed mid-send; close handler cleans up subscriptions.
    }
  }

  broadcastGlobal(event: RealtimeBroadcastEvent): void {
    if (this.sockets.size === 0) return;
    const body = JSON.stringify(event);
    for (const socket of this.sockets) {
      if (socket.readyState !== socket.OPEN) continue;
      try {
        socket.send(body);
      } catch {
        // Isolate faulty sockets.
      }
    }
  }

  broadcastProject(projectId: string, event: RealtimeBroadcastEvent): void {
    const set = this.projectSubscribers.get(projectId);
    if (!set || set.size === 0) return;
    const body = JSON.stringify({ ...event, projectId });
    for (const socket of set) {
      if (socket.readyState !== socket.OPEN) continue;
      try {
        socket.send(body);
      } catch {
        // Isolate faulty sockets.
      }
    }
  }

  get connectionCount(): number {
    return this.sockets.size;
  }

  projectSubscriberCount(projectId: string): number {
    return this.projectSubscribers.get(projectId)?.size ?? 0;
  }
}
