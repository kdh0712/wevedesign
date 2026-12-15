// The 현장 form's status on save (spec docs/superpowers/specs/2026-12-15-site-status-notifications-design.md, stale form):
// the 10-minute check can move a site to 시공중 while an edit form is open, so an edit sends the status only when the person
// changed it there. Otherwise the stored status stays as it is (site saves write only the fields sent).
export function statusToSave(mode: 'new' | 'edit', openedStatus: string, chosenStatus: string): string | undefined {
  if (mode === 'new') return chosenStatus;
  return chosenStatus === openedStatus ? undefined : chosenStatus;
}
