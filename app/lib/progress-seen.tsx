'use client';

import { useEffect } from 'react';

// 읽음 표시: tells the server which records are on the customer's screen (none for the 공사 일정 section, which only counts as
// a visit). It is sent once, when the page is really visible, so a page opened in the background is not a read. Nothing is
// shown and a failure is ignored: the next visit reports again. Only the public page renders this, never the manager preview.
export function ProgressSeen({ code, updateIds }: { code: string; updateIds: string[] }) {
  const ids = updateIds.join('\n');

  useEffect(() => {
    let sent = false;
    const send = () => {
      if (sent || document.visibilityState !== 'visible') return;
      sent = true;
      void fetch(`/progress/${encodeURIComponent(code)}/seen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updateIds: ids ? ids.split('\n') : [] }),
        // The report still goes out when the customer closes the page right away.
        keepalive: true,
      }).catch(() => undefined);
    };
    send();
    document.addEventListener('visibilitychange', send);
    return () => document.removeEventListener('visibilitychange', send);
  }, [code, ids]);

  return null;
}
