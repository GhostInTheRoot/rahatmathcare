const symbols = [
  {
    symbol: '∫',
    className: 'left-[2.5%] top-[13%] hidden text-[58px] md:block',
    delay: '-1s',
    duration: '15s',
  },
  {
    symbol: 'π',
    className: 'right-[3%] top-[9%] hidden text-[48px] sm:block',
    delay: '-6s',
    duration: '13s',
  },
  {
    symbol: '∑',
    className: 'right-[7%] top-[59%] hidden text-[54px] lg:block',
    delay: '-3s',
    duration: '16s',
  },
  {
    symbol: '√',
    className: 'left-[5%] top-[55%] hidden text-[48px] lg:block',
    delay: '-8s',
    duration: '14s',
  },
  {
    symbol: 'θ',
    className: 'left-[44%] top-[6%] hidden text-[32px] xl:block',
    delay: '-5s',
    duration: '12s',
  },
  {
    symbol: 'Δ',
    className: 'right-[36%] top-[4%] hidden text-[25px] lg:block',
    delay: '-2s',
    duration: '18s',
  },
  {
    symbol: '∞',
    className: 'left-[13%] top-[35%] hidden text-[36px] xl:block',
    delay: '-7s',
    duration: '17s',
  },
  {
    symbol: 'f(x)',
    className: 'right-[14%] top-[35%] hidden text-[22px] xl:block',
    delay: '-4s',
    duration: '19s',
  },
]

export function MathBackdrop() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[990px] select-none overflow-hidden"
      aria-hidden="true"
    >
      <div className="absolute inset-x-0 top-0 h-[420px] paper-grid opacity-45" />

      <svg
        className="math-drift-slow absolute -right-32 top-16 hidden h-[34rem] w-[34rem] text-pine/[0.09] md:block"
        viewBox="0 0 520 520"
        fill="none"
        aria-hidden="true"
      >
        <g stroke="currentColor" strokeWidth="1.4">
          <line x1="28" y1="402" x2="492" y2="402" />
          <line x1="260" y1="28" x2="260" y2="492" />
          <path d="M70 402v-7M116 402v-7M162 402v-7M208 402v-7M260 402v-7M312 402v-7M358 402v-7M404 402v-7M450 402v-7" opacity="0.7" />
          <path d="M252 448v-7M252 356v-7M252 310v-7M252 264v-7M252 218v-7M252 172v-7M252 126v-7M252 80v-7" opacity="0.7" />
          <path d="M94 402l10-7M94 402l10 7M260 236l-7 10M260 236l7 10" />
          <path d="M84 66Q260 820 436 66" />
          <line x1="194" y1="402" x2="326" y2="402" strokeDasharray="3 8" opacity="0.65" />
          <circle cx="200" cy="402" r="4" fill="currentColor" stroke="none" />
          <circle cx="320" cy="402" r="4" fill="currentColor" stroke="none" />
          <circle cx="260" cy="443" r="3.5" fill="currentColor" stroke="none" />
        </g>
      </svg>

      <svg
        className="absolute -left-24 top-[30rem] hidden h-72 w-72 text-ink/[0.06] lg:block"
        viewBox="0 0 280 280"
        fill="none"
        aria-hidden="true"
      >
        <g stroke="currentColor" strokeWidth="1.3">
          <circle cx="140" cy="140" r="102" />
          <line x1="18" y1="140" x2="262" y2="140" opacity="0.65" />
          <line x1="140" y1="18" x2="140" y2="262" opacity="0.65" />
          <path d="M140 42L57 188L223 188Z" />
          <line x1="140" y1="42" x2="140" y2="188" strokeDasharray="4 7" opacity="0.7" />
          <path d="M140 172h16v16" opacity="0.7" />
        </g>
      </svg>

      {symbols.map((item) => (
        <span
          key={item.symbol}
          className={`math-drift absolute font-serif italic leading-none text-pine/[0.09] ${item.className}`}
          style={{ animationDelay: item.delay, animationDuration: item.duration }}
        >
          {item.symbol}
        </span>
      ))}

      <span className="absolute left-[48%] top-[47%] hidden -rotate-6 font-serif text-[15px] italic tracking-wide text-ink/[0.08] lg:block">
        a² + b² = c²
      </span>
      <span className="absolute bottom-4 right-[22%] hidden rotate-3 font-serif text-[14px] italic tracking-wide text-ink/[0.07] lg:block">
        sin²θ + cos²θ = 1
      </span>
    </div>
  )
}
