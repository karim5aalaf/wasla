export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#058f6b" />
      <path
        d="M8.5 11.5c0-1.7 1.3-3 3-3h9c1.7 0 3 1.3 3 3v6c0 1.7-1.3 3-3 3h-5.2l-3.6 3v-3h-.2c-1.7 0-3-1.3-3-3v-6Z"
        fill="#fff"
      />
      <path d="M12.3 13.2l1.6 4.3 2.1-3.4 2.1 3.4 1.6-4.3" fill="none" stroke="#058f6b" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <LogoMark />
      <span className="text-lg">
        Wasla <span className="font-normal text-zinc-400">وصلة</span>
      </span>
    </span>
  );
}
