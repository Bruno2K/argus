/* Architectural engraving generated from repeatable geometry. */
export function Mark() {
  return (
    <svg width="37" height="37" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="9" fill="#e9b962" />
      <g fill="none" stroke="#19243e" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
        <path d="M7 13v14q7 0 13 4 6-4 13-4V13M20 29V15q-3-4-9-5v14q5 .3 9 5M20 15q3-4 9-5v14q-5 .3-9 5" />
      </g>
      <path d="M14 9Q20 3 26 9Q20 15 14 9Z" stroke="#19243e" strokeWidth="1.5" fill="none" />
      <circle cx="20" cy="9" r="1.7" fill="#19243e" />
    </svg>
  )
}
const list = (n: number) => Array.from({ length: n }, (_, i) => i)
export function Landscape() {
  return (
    <svg
      className="panorama"
      viewBox="0 0 780 260"
      preserveAspectRatio="xMaxYMax meet"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="air">
          <stop stopColor="#e9ecfc" stopOpacity="0" />
          <stop offset=".42" stopColor="#d8e2ff" />
          <stop offset="1" stopColor="#c7d6fc" />
        </linearGradient>
        <pattern
          id="hatch"
          patternUnits="userSpaceOnUse"
          width="4"
          height="4"
          patternTransform="rotate(26)"
        >
          <path d="M1 0V4" stroke="#233f97" strokeWidth=".9" opacity=".45" />
        </pattern>
        <pattern id="lines" patternUnits="userSpaceOnUse" width="2.6" height="3.5">
          <path d="M0 1H4" stroke="#243b8e" strokeWidth=".8" opacity=".55" />
        </pattern>
        <linearGradient id="mist">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".36" stopColor="white" />
        </linearGradient>
        <mask id="fade">
          <rect width="780" height="260" fill="url(#mist)" />
        </mask>
      </defs>
      <path fill="url(#air)" d="M0 0h780v260H0z" />
      <g mask="url(#fade)">
        <circle cx="445" cy="115" r="74" fill="#fff3d7" />
        <g fill="none" stroke="#819ce2" opacity=".65">
          <path d="M216 173Q404 -83 697 60" strokeDasharray="2 5" />
          <path d="M418 258A168 168 0 0 1 748 196" />
          <path d="M317 68L367 38 397 49 444 20" />
        </g>
        {[
          [317, 68],
          [367, 38],
          [397, 49],
          [444, 20],
          [710, 55],
          [630, 19],
          [278, 112],
          [744, 92],
        ].map(([x, y], i) => (
          <path
            key={i}
            transform={'translate(' + x + ' ' + y + ') scale(' + (i % 3 === 1 ? 1.3 : 0.8) + ')'}
            fill="#617cce"
            d="M0-6Q0 0 5 0Q0 0 0 6Q0 0-5 0Q0 0 0-6"
          />
        ))}
        <g fill="#fcfcfc" opacity=".75">
          <path d="M109 128h251q-23-2-47-5-35-27-76-7-15-5-31 5z" />
          <path d="M606 91h183l-54-6q-12-20-44-4-25-4-31 5z" />
        </g>
        <path
          fill="#afc3f5"
          d="M40 227L170 173 202 182 313 136 329 141 361 130 412 162 470 143 521 164 631 142 725 96 780 121V260H40"
        />
        <path
          fill="#8da9ec"
          d="M0 245L180 196 208 203 266 180 334 158 367 168 413 160 486 176 570 137 630 172 780 118V260H0"
        />
        <path fill="url(#hatch)" d="M90 245L334 158 295 218 419 175 516 240 780 119V260H90" />
        <path fill="#d9e4ff" d="M60 212H780V260H60Z" />
        {list(22).map((i) => (
          <path
            key={i}
            stroke="#7e99db"
            strokeWidth=".8"
            d={'M' + (((i * 71) % 245) + 100) + ' ' + (214 + i * 2.1) + 'h' + ((i % 5) * 47 + 40)}
          />
        ))}
        <g fill="none" stroke="#3653aa" strokeWidth="1.65" strokeLinecap="round">
          {[
            [352, 92],
            [379, 82],
            [395, 98],
            [318, 104],
          ].map(([x, y], i) => (
            <path
              key={i}
              transform={'translate(' + x + ' ' + y + ')scale(' + (1 - i * 0.11) + ')'}
              d="M-9-3Q-3-3 0 2Q3-4 10-5"
            />
          ))}
        </g>
        <path
          fill="#667fcf"
          d="M72 257Q170 199 274 226L310 232 406 250H525V260H72M331 223Q464 164 541 180L780 141V260H510L382 229Z"
        />
        {list(27).map((i) => (
          <Cypress
            key={i}
            x={380 + i * 15}
            y={208 - Math.sin(i * 0.4) * 12}
            h={20 + ((i * 17) % 53)}
            color="#435fb5"
          />
        ))}
        <g transform="translate(451 23)" stroke="#203d91" strokeWidth="1" strokeLinejoin="round">
          <path fill="#819add" d="M-6 118H244V193H-6Z" />
          <path fill="url(#lines)" d="M-6 118H244V193H-6Z" />
          <path fill="#f5f4f3" d="M-9 113h255v7H-9zM-12 190h260v8H-12z" />
          {list(17).map((i) => (
            <g key={i} transform={'translate(' + (i * 14.5 - 3) + ' 0)'}>
              <path fill="#e3eaff" d="M0 120H4V187H0Z" />
              <path fill="#2b489a" d="M6 158V135q3-9 6 0v23zM6 164h6v22H6Z" />
            </g>
          ))}
          <path d="M56 99V76H181V99Z" fill="#819ee7" />
          <path d="M59 76C60 41 84 17 118 14C153 17 177 41 178 76Z" fill="#5b76c7" />
          <path d="M59 76C60 41 84 17 118 14C91 28 88 46 87 76Z" fill="#b4c8f5" />
          <path d="M59 76C60 41 84 17 118 14C153 17 177 41 178 76Z" fill="url(#lines)" />
          {list(11).map((i) => (
            <path
              key={i}
              d={'M118 15 Q' + (62 + 11.2 * i) + ' 27 ' + (61 + i * 11.5) + ' 76'}
              fill="none"
              stroke={i % 2 ? '#f5f7ff' : '#354fa8'}
              strokeWidth="1.6"
            />
          ))}
          <path
            fill="#edf0ff"
            d="M54 75H183V80H54Z M108 18H128V13H108Z M113 13V3H123V13Z M110 3L118-5L126 3Z M118-5V-15"
          />
          <circle cx="118" cy="-15" r="2.2" fill="#3655b9" />
          {list(10).map((i) => (
            <g key={i}>
              <rect x={60 + 12 * i} y="81" width="5" height="18" fill="#f0f3ff" />
              <path d={'M' + (67 + i * 12) + ' 98v-11q2-5 4 0v11z'} fill="#304e9f" />
            </g>
          ))}
          <path fill="#e4eaff" d="M44 97H193V103H44Z" />
          <path fill="#243e90" d="M46 120H189V193H46Z" />
          {list(9).map((i) => (
            <g key={i} transform={'translate(' + (47 + i * 16.4) + ' 0)'}>
              <path fill="#f8f6f1" d="M0 124H12V130H10V185H12V190H0V185H2V130H0Z" />
              <path fill="#7890da" d="M7 130H10V185H7Z" />
              <path d="M5 132V184" stroke="#98adea" />
            </g>
          ))}
          <path fill="#f3f3f2" d="M31 119L118 85 206 119V126H31Z" />
          <path fill="#90a8e6" d="M48 117L118 91 189 117Z" />
          <path fill="url(#hatch)" d="M48 117L118 91 189 117Z" />
          <circle cx="118" cy="106" r="8" fill="#e1eaff" />
          <circle cx="118" cy="106" r="5" fill="#455fae" />
          {list(5).map((i) => (
            <path
              key={i}
              d={
                'M' +
                (40 - i * 5) +
                ' ' +
                (190 + i * 4) +
                'h' +
                (158 + i * 10) +
                'v4H' +
                (40 - i * 5) +
                'Z'
              }
              fill="#eff2ff"
            />
          ))}
        </g>
        <path fill="#344f9f" d="M345 233L455 215H690L780 178V260H469Z" />
        <path fill="#5a74bf" d="M454 215h35l-19 24-34-5-37-5ZM497 234h145l126 26H428Z" />
        {[
          [397, 227, 62],
          [426, 225, 102],
          [447, 233, 77],
          [687, 230, 126],
          [714, 240, 110],
          [769, 230, 172],
          [658, 234, 71],
          [369, 229, 45],
        ].map(([x, y, h], i) => (
          <Cypress key={i} x={x} y={y} h={h} color={i % 3 ? '#1e377d' : '#354f9c'} />
        ))}
        <path
          fill="#1b3378"
          d="M248 260Q304 242 337 254Q429 217 540 260M555 260Q610 232 670 239L780 189V260Z"
        />
        {list(44).map((i) => (
          <circle
            key={i}
            cx={592 + i * 5}
            cy={264 - ((i * 7) % 13) - i * 0.9}
            r={6 + (i % 8)}
            fill={i % 2 ? '#253c87' : '#193477'}
          />
        ))}
      </g>
    </svg>
  )
}
function Cypress({ x, y, h, color }: { x: number; y: number; h: number; color: string }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')scale(' + h / 100 + ')'}>
      <path fill={color} d="M-2 0L-2-7Q-16-14-9-58L-7-56Q-4-94 0-100Q5-93 7-65L9-66Q17-10 2-7V0Z" />
      <path fill="#5874b5" d="M-6-15L-1-83L-2-46L-3-14Z" />
    </g>
  )
}
