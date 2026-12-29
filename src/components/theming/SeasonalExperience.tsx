import React from 'react';
import type { SeasonalExperienceScene } from '@/api/seasonalThemes';

const dots = [
  [12, 6], [36, 22], [58, 4], [79, 37], [106, 16], [128, 44],
  [150, 9], [176, 30], [199, 18], [222, 43],
] as const;

export function hasSeasonalExperienceScene(scene: unknown): boolean {
  return typeof scene === 'string' && ['snowfall', 'ice-skating', 'camping', 'fishing', 'resting'].includes(scene);
}

/** Decorative local SVG. No animation frame loop, URLs or user-supplied markup. */
export function SeasonalExperience({
  scene,
  palette,
  surface = 'landing',
}: {
  scene?: SeasonalExperienceScene;
  palette: { primary: string; secondary: string; gold: string; snow: string };
  surface?: 'landing' | 'dashboard';
}) {
  if (!hasSeasonalExperienceScene(scene)) return null;
  const { primary, secondary, gold, snow } = palette;
  return (
    <svg
      data-seasonal-experience={scene}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 240 120"
      className={`pointer-events-none absolute right-3 h-auto w-32 max-w-[42%] select-none overflow-hidden opacity-90 sm:w-48 lg:w-64 ${surface === 'landing' ? 'top-12' : 'bottom-0'}`}
    >
      <path d="M2 104 Q68 88 126 103 T238 101 V120 H2Z" fill={primary} fillOpacity=".13" />
      {scene === 'snowfall' || scene === 'ice-skating' ? (
        <>
          <path d="M6 99 L33 67 L60 99 M29 93 L67 50 L104 93 M165 95 L199 59 L233 95" fill={snow} fillOpacity=".45" stroke={primary} strokeOpacity=".35" strokeWidth="1.5" strokeLinejoin="round" />
          <ellipse cx="132" cy="107" rx="72" ry="9" fill={snow} fillOpacity=".45" />
          <g className="seasonal-snow-fall" fill={snow}>
            {dots.map(([x,y], index) => <circle key={x} cx={x} cy={y} r={index % 3 === 0 ? 2.1 : 1.4} fillOpacity={.65} />)}
          </g>
          {scene === 'ice-skating' && (
            <g className="seasonal-mini-glide" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="132" cy="58" r="5.5" fill={gold} />
              <path d="M126 54 Q132 47 137 54 L138 58 L126 58Z" fill={secondary}/>
              <path d="M132 65 L124 82 L140 83 L134 66Z" fill={secondary} />
              <path d="M129 68 L116 75 L109 68 M135 69 L148 63" stroke={primary} strokeWidth="4" fill="none" />
              <path d="M128 83 L119 96 L109 98 M137 83 L146 95 L155 95" stroke={primary} strokeWidth="4" fill="none" />
              <path d="M106 101 L119 101 M144 98 L158 98" stroke={secondary} strokeWidth="1.6" />
              <path d="M130 65 L141 67 L151 73" stroke={gold} strokeWidth="3" fill="none" />
            </g>
          )}
        </>
      ) : scene === 'camping' ? (
        <>
          <circle cx="155" cy="22" r="10" fill={gold} fillOpacity=".6" />
          <path d="M18 97 L42 62 L65 97 M171 101 L197 58 L222 101" fill={primary} fillOpacity=".45" />
          <path d="M43 102 L109 42 L174 102Z" fill={gold} fillOpacity=".82" stroke={primary} strokeWidth="2" strokeLinejoin="round"/>
          <path d="M86 102 L109 62 L132 102Z" fill={primary} />
          <path d="M109 62 V102 M43 102 H174" stroke={snow} strokeOpacity=".8" strokeWidth="2"/>
          <g className="seasonal-mini-sway"><path d="M183 103 Q175 93 185 82 Q191 89 190 93 Q196 91 197 103Z" fill={secondary}/><path d="M187 103 Q184 96 189 92 Q193 98 193 103Z" fill={gold}/></g>
          <path d="M177 105 L200 105" stroke={primary} strokeWidth="3" strokeLinecap="round"/>
        </>
      ) : scene === 'fishing' ? (
        <>
          <path d="M4 101 Q58 95 116 100 T236 100" fill="none" stroke={primary} strokeOpacity=".35" strokeWidth="3" />
          <path d="M81 89 H175 L157 106 H103Z" fill={secondary} fillOpacity=".8" stroke={primary} strokeWidth="2" />
          <circle cx="121" cy="60" r="6" fill={gold} />
          <path d="M114 56 H131 L126 52 H118Z" fill={primary}/>
          <path d="M116 68 L113 85 L132 85 L127 68Z" fill={primary}/>
          <g className="seasonal-mini-sway"><path d="M124 72 L142 66 L190 42 Q207 42 208 64" fill="none" stroke={primary} strokeWidth="2" strokeLinecap="round"/><path d="M208 64 V91" stroke={gold} strokeWidth="1.3"/><circle cx="208" cy="92" r="2.6" fill={secondary}/></g>
        </>
      ) : (
        <>
          <circle cx="193" cy="27" r="10" fill={gold} fillOpacity=".65" />
          <path d="M40 102 V42 M200 103 V53" stroke={primary} strokeWidth="8" strokeLinecap="round" />
          <path d="M17 66 L40 25 L64 66 M177 75 L200 34 L223 75" fill={primary} fillOpacity=".67" />
          <path d="M40 57 Q121 116 200 65" stroke={primary} strokeWidth="2" fill="none" />
          <g className="seasonal-mini-sway">
            <path d="M60 71 Q121 112 179 79 Q128 116 60 71Z" fill={secondary} fillOpacity=".85" stroke={primary} strokeWidth="1.6" strokeLinejoin="round"/>
            <circle cx="96" cy="81" r="6.5" fill={gold}/>
            <path d="M104 84 L124 91 L153 87" stroke={snow} strokeWidth="8" strokeLinecap="round" fill="none"/>
          </g>
        </>
      )}
    </svg>
  );
}
