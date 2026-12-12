// A save rejected because of one field (brief F1): a short red line under that field. The field itself gets
// aria-invalid, aria-describedby={id} and invalidFieldClass, and the form moves focus to it.

// Important (!) so the red border wins over the field's own border colours.
export const invalidFieldClass = 'border-[#b42318]! focus:border-[#b42318]!';

export function FieldError({ id, text }: { id: string; text: string }) {
  return (
    <p id={id} className="text-xs font-semibold text-[#b42318]">
      {text}
    </p>
  );
}

// Moves focus to a refused field and brings it to the middle of the screen. A phone scrolls a focused input into view
// by itself, and on this page (drawn at [zoom:0.9]) it can overshoot and leave the field just above the screen, so the
// position is checked again once that scroll has settled.
export function focusField(element: HTMLElement | null | undefined) {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'center' });
  window.setTimeout(() => {
    const box = element.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) element.scrollIntoView({ block: 'center' });
  }, 600);
}
