// The 현장 form's status on save (spec docs/superpowers/specs/2026-12-15-site-status-notifications-design.md, stale form):
// the 10-minute check can move a site to 시공중 while an edit form is open, so an edit sends the status only when the person
// changed it there. Otherwise the stored status stays as it is (site saves write only the fields sent).
export function statusToSave(mode: 'new' | 'edit', openedStatus: string, chosenStatus: string): string | undefined {
  if (mode === 'new') return chosenStatus;
  return chosenStatus === openedStatus ? undefined : chosenStatus;
}

// When the stored status changes under an open edit form (the check moved the site), the form takes it as its starting
// point, and its select follows unless the person had already picked another status. Choosing the old status again is then
// a change that is sent. Null when nothing changed underneath.
export function followStoredStatus(openedStatus: string, chosenStatus: string, storedStatus: string): { opened: string; chosen: string } | null {
  if (openedStatus === storedStatus) return null;
  return { opened: storedStatus, chosen: chosenStatus === openedStatus ? storedStatus : chosenStatus };
}
