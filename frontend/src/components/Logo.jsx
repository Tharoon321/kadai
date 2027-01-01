// The Kadai mark: a small shop under an awning (same drawing as public/favicon.svg).
export default function Logo({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#15803d" />
      <path d="M6 15h20v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="#fff" />
      <path d="M13 26v-5.5a3 3 0 0 1 6 0V26z" fill="#15803d" />
      <path
        d="M7 6h18l2.5 7.5a2.9 2.9 0 0 1-5.75.5 2.9 2.9 0 0 1-5.75 0 2.9 2.9 0 0 1-5.75 0 2.9 2.9 0 0 1-5.75-.5z"
        fill="#f0b13c"
      />
    </svg>
  )
}
