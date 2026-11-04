/** Loaded barbell, side view, tilted like it's mid-lift. */
export function Logo({ href }: { href?: string }) {
  const inner = (
    <>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="var(--orange)" />
        <g transform="rotate(-12 32 32)" fill="#111">
          <rect x="6" y="29" width="52" height="6" rx="3" />
          <rect x="17" y="16" width="8" height="32" rx="2.5" />
          <rect x="11" y="21" width="5" height="22" rx="2" />
          <rect x="39" y="16" width="8" height="32" rx="2.5" />
          <rect x="48" y="21" width="5" height="22" rx="2" />
        </g>
      </svg>
      <span>Barpath</span>
    </>
  );
  return href ? (
    <a className="logo" href={href} aria-label="Barpath home">
      {inner}
    </a>
  ) : (
    <span className="logo">{inner}</span>
  );
}

/** Round profile button: Google photo when there is one, else the first initial. */
export function Avatar({ name, photo, active }: { name: string | null; photo?: string; active: boolean }) {
  return (
    <a className="avatar-btn" href="#/profile" aria-label="Profile and settings" aria-current={active ? "page" : undefined}>
      {photo ? <img src={photo} alt="" referrerPolicy="no-referrer" /> : <span>{(name ?? "?").slice(0, 1).toUpperCase()}</span>}
    </a>
  );
}
