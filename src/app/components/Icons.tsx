import type { ReactNode } from 'react';

interface SvgProps {
  size?: number;
  children: ReactNode;
}

function Svg({ size = 16, children }: SvgProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function IconSearch({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.5 16.5 4.5 4.5" />
    </Svg>
  );
}

export function IconSettings({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </Svg>
  );
}

export function IconPlay({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconPause({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M9 5v14M15 5v14" strokeWidth={2.4} />
    </Svg>
  );
}

export function IconTrash({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
      <path d="M10 11v5M14 11v5" />
    </Svg>
  );
}

export function IconDownload({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 4v10m0 0 4-4m-4 4-4-4" />
      <path d="M5 18h14" />
    </Svg>
  );
}

export function IconUndo({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M9 7 4 12l5 5" />
      <path d="M4 12h9a6 6 0 0 1 6 6v1" />
    </Svg>
  );
}

export function IconRefresh({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M20 11a8 8 0 1 0-2.5 6.4" />
      <path d="M20 5v6h-6" />
    </Svg>
  );
}

export function IconX({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="m6 6 12 12M18 6 6 18" />
    </Svg>
  );
}

export function IconChevronLeft({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="m14 6-6 6 6 6" />
    </Svg>
  );
}

export function IconChevronRight({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="m10 6 6 6-6 6" />
    </Svg>
  );
}

export function IconExternal({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M14 4h6v6" />
      <path d="M20 4 10 14" />
      <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
    </Svg>
  );
}

export function IconAlert({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 4 3 20h18z" />
      <path d="M12 10v4M12 17.5v.5" />
    </Svg>
  );
}

export function IconBookmark({ size = 20 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M7 4h10v16l-5-3.5L7 20z" />
    </Svg>
  );
}
