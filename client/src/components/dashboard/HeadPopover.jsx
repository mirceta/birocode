import { useEffect, useId, useRef, useState } from 'react';

// A small disclosure for the compact header layouts (openspec agent-view-compact-header): a
// chip-sized trigger that opens ONE panel holding an existing header section unchanged (the
// git block, the understanding row, the apps list…). The section keeps its own controls and
// handlers — this only moves where they appear, so every control stays one click away.
// Closes on Escape, on an outside pointer, or on the trigger again; the trigger reports
// aria-expanded / aria-controls for keyboard users. Panels open below the trigger (side
// "below", aligned left or right) or to its right (side "right", for the rail).
export default function HeadPopover({
  label,
  title,
  badge = null,
  className = '',
  panelClassName = '',
  side = 'below',
  align = 'left',
  disabled = false,
  children,
  ...rest
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); rootRef.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <span ref={rootRef} className={`head-pop${open ? ' head-pop--open' : ''} ${className}`.trim()} {...rest}>
      <button
        type="button"
        className="head-pop__btn"
        title={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        {badge != null && badge !== '' && <span className="head-pop__badge">{badge}</span>}
      </button>
      {open && (
        <div id={id} role="dialog" aria-label={title} className={`head-pop__panel head-pop__panel--${side} head-pop__panel--${align} ${panelClassName}`.trim()}>
          {children}
        </div>
      )}
    </span>
  );
}
