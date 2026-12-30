export default function BrandMark({ className = 'size-7 shrink-0 rounded-[6px]' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="ad-hdr-bg" x1="20" y1="20" x2="492" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D173B" />
          <stop offset="100%" stopColor="#0D0B1A" />
        </linearGradient>
        <linearGradient id="ad-hdr-edge" x1="120" y1="120" x2="392" y2="380" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient id="ad-hdr-deck" x1="96" y1="392" x2="416" y2="392" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="50%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill="url(#ad-hdr-bg)" />
      <path
        d="M256 132 L172 234 M256 132 L340 234 M172 234 L126 322 M172 234 L218 322 M340 234 L294 322 M340 234 L386 322"
        stroke="url(#ad-hdr-edge)"
        strokeWidth="22"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="126" cy="322" r="26" fill="#38BDF8" />
      <circle cx="218" cy="322" r="26" fill="#60A5FA" />
      <circle cx="294" cy="322" r="26" fill="#818CF8" />
      <circle cx="386" cy="322" r="26" fill="#A78BFA" />
      <circle cx="172" cy="234" r="30" fill="#E0F2FE" />
      <circle cx="340" cy="234" r="30" fill="#EDE9FE" />
      <circle cx="256" cy="132" r="44" fill="#FFFFFF" opacity="0.16" />
      <circle cx="256" cy="132" r="32" fill="#FFFFFF" />
      <rect x="96" y="376" width="320" height="36" rx="18" fill="url(#ad-hdr-deck)" />
    </svg>
  );
}
