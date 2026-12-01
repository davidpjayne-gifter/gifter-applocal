export default function BrandMark({ size = 72 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 72 72"
      aria-hidden="true"
      className="mx-auto"
    >
      <rect width="72" height="72" rx="16" fill="#007AFF" />
      <rect x="16" y="32" width="40" height="24" rx="4" fill="#fff" />
      <path d="M16 40h40" stroke="#007AFF" strokeWidth="3" />
      <path d="M36 32v24" stroke="#007AFF" strokeWidth="3" />
      <path
        d="M36 32c-4.2-6.2-11.4-7-14.2-2.6-2.6 4.1 1.2 7.4 6.4 6.6 4.2-.6 7.8-4 7.8-4s3.6 3.4 7.8 4c5.2.8 9-2.5 6.4-6.6C47.4 25 40.2 25.8 36 32z"
        fill="#fff"
      />
    </svg>
  );
}
