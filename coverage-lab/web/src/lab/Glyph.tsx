export function CaretRight({ angle }: { angle: number }) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <path transform={"rotate(" + angle + " 8 8)"} fill="currentColor" d="M8 1l5 13-5-3-5 3Z" />
    </svg>
  );
}
