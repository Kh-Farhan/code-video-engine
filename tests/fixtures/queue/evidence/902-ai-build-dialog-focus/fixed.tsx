import { useEffect, useRef } from "react";

export default function Modal({ open, children }: { open: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return <dialog ref={ref}>{children}</dialog>;
}
