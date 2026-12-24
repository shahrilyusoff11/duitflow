import "./wallet-mascot.css";

type Mood = "welcome" | "planning" | "resting" | "searching" | "saved" | "worried" | "surprised" | "celebrating";

function Eyes({ mood }: { mood: Mood }) {
  if (mood === "resting") return <path d="M55 60q5 7 10 0m13 0q5 7 10 0" />;
  if (mood === "celebrating") return <path d="M55 60q5-10 11 0m11 0q6-10 11 0" strokeWidth="4" />;
  if (mood === "surprised") return <>
    {[60, 84].map(cx => <g key={cx}><circle cx={cx} cy="57" r="9" fill="#fff9ea" /><circle cx={cx} cy="57" r="2" fill="currentColor" /></g>)}
  </>;
  const eye = <path fill="currentColor" stroke="none" d="M1-8Q5-8 5-3L1 0l4 1Q4 8 0 8Q-5 8-5 0Q-5-8 1-8Z" />;
  return <>
    <g transform="translate(60 59)">{eye}</g>
    {mood === "saved" ? <>
      <g className="wallet-eye"><g transform="translate(83 59)">{eye}</g></g>
      <path className="wallet-wink" d="M78 61q4-7 11-1" strokeWidth="3.5" />
    </> : <g transform="translate(83 59)">{eye}</g>}
    {mood === "planning" && <path d="M55 48q4-5 10-2m14-1 9 3" strokeWidth="2.5" />}
    {mood === "worried" && <path d="M53 49q7 0 11-5m14 0q5 5 11 5" />}
  </>;
}

function Accessory({ mood }: { mood: Mood }) {
  switch (mood) {
    case "worried":
      return <path d="M35 31q-20 22-6 25 14 2 6-25Z" fill="#8bd7ff" />;
    case "surprised":
      return <path d="m25 29 3 18m-5-19 4 1 1 12ZM29 56h.1" stroke="var(--ink)" strokeWidth="5" />;
    case "celebrating":
      return <g className="wallet-confetti" strokeWidth="5">
        <path d="m17 13 4 6m111 47 8-2" stroke="#fd8341" />
        <path d="m33 42-11 2m91-33 4-7" stroke="#52bd9e" />
        <path d="m44 9-5 6m101 17 7-4" stroke="#a68af2" />
        <path d="m12 65 6-5m61-52 3 6" stroke="#f4b620" />
      </g>;
    case "welcome":
      return <g className="wallet-coin" transform="translate(25 31) rotate(-21)">
        <circle cy="2" r="13" fill="#ec8e27" />
        <circle cy="-1" r="13" fill="#ffda58" />
        <path d="M-4-5q4-5 9-1" stroke="#fff8d7" />
        <path d="M0-4v7" />
        <path d="M-5 19l-2 5m10-5-1 6" stroke="var(--ink)" strokeWidth="2" />
      </g>;
    case "planning":
      return <g transform="translate(28 43) rotate(-23)">
        <path d="M-7-15h14v49L0 50l-7-16Z" fill="#ffe6b4" />
        <path d="M-7-15h14v49H-7Z" fill="#ffda58" />
        <rect x="-7" y="-23" width="14" height="11" rx="3" fill="#ff9393" />
        <path d="M-7-6h14M-3 44h6M0-5v38" strokeWidth="2" />
      </g>;
    case "searching":
      return <g transform="translate(59 58) rotate(38)">
        <rect x="-5" y="16" width="10" height="32" rx="5" fill="#a18cdf" />
        <circle r="19" fill="#fff7e8" />
        <circle r="14" fill="#acf0ff" />
        <ellipse rx="6" ry="10" fill="currentColor" transform="rotate(-38)" />
        <path d="M-9-3q1-5 5-6" stroke="white" />
      </g>;
    case "resting":
      return <path d="M19 45h9l-9 10h9M7 24h12L7 38h12M29 13h8l-8 9h8" stroke="var(--ink)" />;
    case "saved":
      return <g transform="translate(118 36)">
        <circle r="18" fill="#8cedb4" />
        <path d="m-8 0 6 6L9-6" strokeWidth="4" />
      </g>;
  }
}

export function WalletMascot({ mood }: { mood: Mood }) {
  const saved = mood === "saved";
  const resting = mood === "resting";
  return <svg className="wallet-mascot" data-mood={mood} aria-hidden="true" focusable="false"
    viewBox={saved ? "21 6 118 100" : "0 0 160 116"} width={saved ? 58 : 160}
    fill="none" stroke="currentColor" strokeWidth={saved ? 4 : 3} strokeLinecap="round" strokeLinejoin="round">
    {!saved && <ellipse cx="81" cy="103" rx="50" ry="5" stroke="none" fill="var(--ink)" opacity=".15" />}
    <g className="wallet-spark" fill="#ffda58" stroke="var(--ink)" strokeWidth="1.8">
      <path d="M130 9q1 10 9 11-8 1-9 11-1-10-9-11 8-1 9-11Z" />
      {!saved && <path d="M145 42q1 7 6 8-5 1-6 8-1-7-6-8 5-1 6-8Z" />}
    </g>
    <g className="wallet-body">
      <g transform={resting ? "rotate(8 80 61)" : "rotate(-6 80 61)"}>
        <path d="M37 75V37q0-8 10-9l59-4q9 0 9 9v41Z" fill="#de4d19" />
        <g className="wallet-notes">
          <path d="M43 37 59 9l47 27-12 16Z" fill="#a2e7bc" />
          <path d="m57 39 43-28 13 29Z" fill="#bceecb" />
          <path d="m76 36 19-13q2 3 5 1l6 11M54 33l7-12 13 8" strokeWidth="1.8" />
        </g>
        <path d="M37 34q0 6 10 6h66q9 0 9 9v37q0 10-10 10H48q-11 0-11-11Z" fill="#ff742e" />
        <path d="M39 84q1 9 10 9h64q7 0 7-7v-4H39Z" fill="#f65818" stroke="none" />
        {!saved && <path d="M44 81v-9m4 16h62q5 0 5-5V48h-14" strokeWidth="1.5" strokeDasharray="3 4" />}
        <path d="M124 56h-15a10 10 0 0 0 0 20h15Z" fill="#ffce50" />
        <circle cx="109" cy="66" r="2" fill="currentColor" />
        <path d="M49 68h6m34 0h6" stroke="#ed4b39" strokeWidth="4.5" />
        <Eyes mood={mood} />
        {mood === "worried" ? <path d="M65 78q7-9 14 0" /> :
          mood === "surprised" ? <ellipse cx="72" cy="75" rx="6" ry="8" fill="currentColor" /> :
          resting || mood === "planning" ? <path d="M67 71q4 5 9 0" /> : mood === "searching"
          ? <circle cx="75" cy="75" r="4" fill="currentColor" />
          : <><path d="M60 70q11 6 23-2-3 15-12 15-7 0-11-13Z" fill="currentColor" />
            <path d="M67 78q4-5 10-2-5 9-10 2Z" fill="#ff9292" stroke="none" /></>}
      </g>
      <Accessory mood={mood} />
      {!saved && <>
        <g className="wallet-hand" fill="#fff9ea" transform={mood === "searching" ? "translate(-6 -4)" : undefined}>
          <path d="M31 88q-9-3-6-12 2-5 7-4 1-6 7-5 4-6 9-2 8 8 1 19-6 9-18 4Z" />
          <path d="M32 72q-1 3 1 7m6-12q-2 5 0 10" strokeWidth="2" />
        </g>
        <g fill="#fff9ea">
          <path d="M109 88q3-8 10-5 2-7 8-4 6-4 11 4 6 15-10 18-17 2-19-13Z" />
          <path d="M119 83q-1 4 2 7m6-11q-2 4 1 9" strokeWidth="2" />
        </g>
      </>}
    </g>
  </svg>;
}
