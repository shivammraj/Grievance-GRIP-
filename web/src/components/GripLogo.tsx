export function GripLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="40" height="40" rx="10" fill="#D97732" />
      <circle cx="20" cy="20" r="13" stroke="#FFF7F0" strokeWidth="1.75" strokeDasharray="3 2" />
      <circle cx="20" cy="20" r="7.5" stroke="#FEF0E3" strokeWidth="1.75" />
      <circle cx="20" cy="20" r="2.5" fill="#FFF7F0" />
      <path
        d="M20 7V12.5M20 27.5V33M7 20H12.5M27.5 20H33"
        stroke="#FFF7F0"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
