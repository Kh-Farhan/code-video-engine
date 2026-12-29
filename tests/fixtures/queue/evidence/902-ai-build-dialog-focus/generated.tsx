export default function Modal({ open, children }: { open: boolean; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="overlay">
      <div role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}
