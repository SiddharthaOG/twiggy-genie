import Link from "next/link";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Twiggy Genie home">
      <span className="grid h-9 w-9 place-items-center rounded-[13px] bg-[#1b1410] text-[#ffb703]">
        <span className="display-font text-2xl leading-none">t</span>
      </span>
      {!compact && <span className="text-[15px] font-extrabold tracking-tight">twiggy<span className="font-normal text-[#fb8500]"> genie</span></span>}
    </Link>
  );
}
