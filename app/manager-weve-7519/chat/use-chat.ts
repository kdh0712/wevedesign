'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { browserChatEnv, createChatApi, type ChatRequest } from './chat-api';
import { createChatClient, type ChatClient, type ChatRoomClient } from './chat-client';

export const useChatState = (client: ChatClient) => useSyncExternalStore(client.subscribe, client.getState, client.getState);
export const useRoomState = (room: ChatRoomClient) => useSyncExternalStore(room.subscribe, room.getState, room.getState);

// One client per page and person. personKey changes with whoever is logged in; the old client then sends nothing more.
// request must keep its identity while the same person is logged in.
export function useChatClient(request: ChatRequest, personKey: string): ChatClient {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const client = useMemo(() => createChatClient(createChatApi(request), browserChatEnv), [request, personKey]);

  useEffect(() => {
    const onVisible = () => client.setVisible(!document.hidden);
    // Leaving the page would drop a message on its way or one that failed.
    const onLeave = (event: BeforeUnloadEvent) => {
      if (client.hasUnsent()) event.preventDefault();
    };
    onVisible();
    client.start();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      client.end();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('beforeunload', onLeave);
    };
  }, [client]);

  return client;
}
