/**
 * Crisp animated SVG recreation of the VARISAIX VX logo mark:
 *  - Ribbon V with teal-to-cobalt gradient & folded arch
 *  - ECG heartbeat waveform drawing cleanly across
 *  - Medical "+" nestled under the arch
 *  - Dotted X radiating diagonally from the central pulse node
 */
const DOTTED_X_POINTS = [
  // Top-right arm
  { cx: 247, cy: 84, r: 7.2, fill: '#009FB8', delay: '1.16s' },
  { cx: 264, cy: 63, r: 7.6, fill: '#00A8C6', delay: '1.22s' },
  { cx: 281, cy: 42, r: 7.6, fill: '#00B0D1', delay: '1.28s' },
  { cx: 298, cy: 21, r: 7.4, fill: '#00B7DB', delay: '1.34s' },
  // Bottom-left arm
  { cx: 213, cy: 126, r: 7.2, fill: '#00A59B', delay: '1.18s' },
  { cx: 196, cy: 147, r: 7.6, fill: '#00AE8F', delay: '1.24s' },
  { cx: 179, cy: 168, r: 7.6, fill: '#00B587', delay: '1.30s' },
  { cx: 162, cy: 189, r: 7.4, fill: '#00BA83', delay: '1.36s' },
  // Bottom-right arm
  { cx: 247, cy: 126, r: 7.2, fill: '#00A4BD', delay: '1.20s' },
  { cx: 264, cy: 147, r: 7.6, fill: '#00ABC8', delay: '1.26s' },
  { cx: 281, cy: 168, r: 7.6, fill: '#00B2D2', delay: '1.32s' },
  { cx: 298, cy: 189, r: 7.4, fill: '#00B8DB', delay: '1.38s' }
];

export default function VxLogoAnimated({ animated = true, className = '' }) {
  return (
    <svg
      className={`vx-mark-svg ${animated ? '' : 'vx-mark-static'} ${className}`}
      viewBox="0 0 340 212"
      role="img"
      aria-label="VARISAIX VX Logo"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="vxGradLeft" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00B08E" />
          <stop offset="55%" stopColor="#0095A8" />
          <stop offset="100%" stopColor="#0073C0" />
        </linearGradient>

        <linearGradient id="vxGradMid" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0072BF" />
          <stop offset="55%" stopColor="#0098CE" />
          <stop offset="100%" stopColor="#00B1D4" />
        </linearGradient>

        <linearGradient id="vxGradFold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#008AC7" />
          <stop offset="100%" stopColor="#00A89C" />
        </linearGradient>

        <linearGradient id="vxGradEcg" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#009CB0" />
          <stop offset="50%" stopColor="#007AC5" />
          <stop offset="100%" stopColor="#00A8B5" />
        </linearGradient>

        <linearGradient id="vxGradPlus" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00A2D4" />
          <stop offset="100%" stopColor="#0082C3" />
        </linearGradient>
      </defs>

      {/* Left diagonal ribbon leg of V */}
      <g className="vx-ribbon-left">
        <path
          d="M36 22 L66 22 L120 182 L102 192 C96 195 90 192 87 185 Z"
          fill="url(#vxGradLeft)"
        />
        {/* subtle depth fold near the bottom tip */}
        <path
          d="M78 135 L102 192 L120 182 L94 128 Z"
          fill="#005FA8"
          opacity="0.22"
        />
      </g>

      {/* Right arch ribbon rising from V tip */}
      <g className="vx-ribbon-right">
        <path
          d="M87 185 C91 193 102 195 111 190 C116 187 120 182 122 175 L154 78 C161 56 172 34 186 24 C194 18 202 18 209 22 L180 42 C174 49 169 62 164 78 L128 184 C124 195 112 199 98 197 Z"
          fill="url(#vxGradMid)"
        />
      </g>

      {/* Back twist ribbon connecting the arch downward toward the X node */}
      <g className="vx-ribbon-fold">
        <path
          d="M174 34 C188 18 210 18 223 36 L252 80 L230 92 L201 47 C194 37 184 37 174 44 Z"
          fill="url(#vxGradFold)"
        />
      </g>

      {/* Medical "+" cross tucked under the arch */}
      <g className="vx-plus-group">
        <rect
          x="196"
          y="58"
          width="16"
          height="32"
          rx="4"
          fill="#FFFFFF"
        />
        <rect
          x="188"
          y="66"
          width="32"
          height="16"
          rx="4"
          fill="#FFFFFF"
        />
        <rect
          x="198.5"
          y="60.5"
          width="11"
          height="27"
          rx="2.6"
          fill="url(#vxGradPlus)"
        />
        <rect
          x="190.5"
          y="68.5"
          width="27"
          height="11"
          rx="2.6"
          fill="url(#vxGradPlus)"
        />
      </g>

      {/* Crisp white knockout behind ECG line for exact layered look */}
      <path
        className="vx-ecg-path"
        d="M84 105 L112 105 L122 86 L133 122 L145 94 L156 105 L167 78 L179 138 L191 96 L201 114 L211 105 L230 105"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* ECG Heartbeat Line */}
      <path
        className="vx-ecg-path"
        d="M84 105 L112 105 L122 86 L133 122 L145 94 L156 105 L167 78 L179 138 L191 96 L201 114 L211 105 L230 105"
        fill="none"
        stroke="url(#vxGradEcg)"
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Pulse halo ring on central junction dot */}
      <circle
        className="vx-pulse-ring"
        cx="230"
        cy="105"
        r="12"
        fill="none"
        stroke="#00A8C6"
        strokeWidth="2.5"
      />

      {/* Center junction dot of the dotted X */}
      <circle
        className="vx-x-center"
        cx="230"
        cy="105"
        r="11.2"
        fill="#009BB4"
      />

      {/* Dotted X radiating circles */}
      {DOTTED_X_POINTS.map((dot, idx) => (
        <circle
          key={idx}
          className="vx-x-dot"
          cx={dot.cx}
          cy={dot.cy}
          r={dot.r}
          fill={dot.fill}
          style={animated ? { animationDelay: dot.delay } : undefined}
        />
      ))}
    </svg>
  );
}
