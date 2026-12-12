// Shown next to a save button while its form has unsaved changes (brief F7). Plain props: it can be rendered on its own.
// onDiscard adds a [되돌리기] button; the caller asks before dropping the changes.
export function UnsavedChangesMarker({ onDiscard, disabled }: { onDiscard?: () => void; disabled?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#8b6420]">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#d99a1e]" />
        저장하지 않은 변경 사항
      </span>
      {onDiscard && (
        <button
          type="button"
          onClick={onDiscard}
          disabled={disabled}
          className="text-sm font-semibold text-[#60717d] underline underline-offset-2 hover:text-[#171512] disabled:opacity-60"
        >
          되돌리기
        </button>
      )}
    </span>
  );
}
