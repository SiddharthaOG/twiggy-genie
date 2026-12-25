import Link from "next/link";

export function TwiggyMark({
  className = "h-5 w-5",
  animated = false
}: {
  className?: string;
  animated?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Resting plate / horizon line */}
      <path
        d="M8 29h24"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        className="text-[var(--tw-paper)]"
      />
      {/* Sculptural cloche / vessel dome */}
      <path
        d="M11 29c0-6.627 4.029-12 9-12s9 5.373 9 12"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        className="text-[var(--tw-saffron)]"
      />
      {/* Stem & warm steam whisper */}
      <path
        d="M20 17v-3.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        className="text-[var(--tw-accent)]"
      />
      <path
        d="M17.5 10.5c1.5-2 3.5-2 5 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className={animated ? "tw-mark-steam text-[var(--tw-saffron)]" : "text-[var(--tw-saffron)]"}
      />
      {/* Inner ember pearl */}
      <circle
        cx="20"
        cy="23.5"
        r="2"
        fill="currentColor"
        className="text-[var(--tw-paper)]"
      />
    </svg>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      className="group inline-flex items-center gap-2.5 focus-visible:outline-offset-4"
      aria-label="Twiggy Genie home"
      data-cursor="interactive"
    >
      <span className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-[13px] bg-[var(--tw-espresso)] shadow-[0_6px_18px_rgba(31,23,18,.18)] transition-transform duration-300 group-hover:-translate-y-0.5">
        <TwiggyMark className="h-6 w-6" animated />
      </span>
      {!compact && (
        <span className="flex items-baseline gap-1.5 leading-none">
          <span className="display-font text-[20px] font-semibold tracking-tight text-[var(--tw-espresso)]">
            twiggy
          </span>
          <span className="eyebrow text-[9px] text-[var(--tw-action)]">
            genie
          </span>
        </span>
      )}
    </Link>
  );
}
