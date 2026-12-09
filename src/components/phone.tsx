/** Phone numbers always read left-to-right, also inside Arabic text. */
export function Phone({ phone, className = "" }: { phone: string; className?: string }) {
  return (
    <span dir="ltr" className={className}>
      +{phone}
    </span>
  );
}
