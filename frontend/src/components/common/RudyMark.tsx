interface RudyMarkProps {
  size?: number;
  className?: string;
}

export function RudyMark({ size = 24, className = "" }: RudyMarkProps) {
  return (
    <img
      src="/rudy-logo.png"
      alt="Rudy"
      width={size}
      height={size}
      draggable={false}
      className={`select-none object-contain ${className}`}
      style={{
        width: size,
        height: size,
        filter: "drop-shadow(0 2px 6px rgba(0, 0, 0, 0.25))",
      }}
    />
  );
}
