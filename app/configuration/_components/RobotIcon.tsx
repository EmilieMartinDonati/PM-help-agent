/** The assistant's robot (original drawing). */
export default function RobotIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <line x1="32" y1="6" x2="32" y2="14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="6" r="4" className="fill-amber-300" />
      <rect x="6" y="26" width="6" height="14" rx="3" className="fill-sky-200" />
      <rect x="52" y="26" width="6" height="14" rx="3" className="fill-sky-200" />
      <rect x="11" y="14" width="42" height="38" rx="12" className="fill-white" />
      <rect x="16" y="20" width="32" height="20" rx="8" className="fill-zinc-900" />
      <circle cx="25" cy="30" r="4" className="fill-cyan-300" />
      <circle cx="39" cy="30" r="4" className="fill-cyan-300" />
      <path d="M24 45 q8 5 16 0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
