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
