'use client';

import React, { useMemo, useState } from 'react';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Typography } from '@/design-system/components/Typography';

export interface BarChartDatum {
  label: string;
  value: number;
  color?: string;
}

export interface SimpleBarChartProps {
  data: BarChartDatum[];
  maxValue?: number;
  height?: number;
  showValues?: boolean;
  caption?: string;
  formatValue?: (value: number) => string;
  emptyText?: string;
}

function formatCompactValue(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}${(abs / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `${sign}${(abs / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${Math.round(abs)}`;
}

export function SimpleBarChart({
  data,
  maxValue,
  height = 160,
  showValues = true,
  caption = 'Spending bar chart',
  formatValue = formatCompactValue,
  emptyText = 'No data available',
}: SimpleBarChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const safeMax = useMemo(() => {
    if (typeof maxValue === 'number' && maxValue > 0) return maxValue;
    return Math.max(...data.map((d) => Math.max(0, d.value)), 1);
  }, [data, maxValue]);

  const hasAnyPositive = useMemo(
    () => data.some((d) => d.value > 0),
    [data],
  );

  if (data.length === 0) {
    return (
      <figure aria-label={caption} className="w-full">
        <div
          className="flex w-full flex-col items-center justify-center border text-center"
          style={{
            height: `${height}px`,
            borderRadius: 'var(--token-semantic-radii-control)',
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            borderColor: 'var(--token-semantic-colors-border-subtle)',
          }}
        >
          <AppIcon
            name="bar-chart-2"
            size={24}
            color="var(--token-semantic-colors-text-tertiary)"
          />
          <Typography variant="caption" color="textSecondary" className="mt-1">
            {emptyText}
          </Typography>
        </div>
        <figcaption className="sr-only">{caption}</figcaption>
      </figure>
    );
  }

  return (
    <figure aria-label={caption} className="w-full min-w-0">
      <div
        className="relative flex w-full flex-col"
        style={{ height: `${height}px` }}
        onMouseLeave={() => setActiveIndex(null)}
      >
        {/* Plot Area with Subtle Token Gridlines */}
        <div className="relative flex min-h-0 flex-1 items-end justify-around gap-2 px-1 pt-5">
          {/* Background horizontal reference lines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-5 bottom-0 flex flex-col justify-between"
          >
            <div
              className="w-full border-t border-dashed"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            />
            <div
              className="w-full border-t border-dashed"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            />
            <div
              className="w-full border-t"
              style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
            />
          </div>

          {data.map((item, index) => {
            const safeVal = Math.max(0, item.value);
            const ratio = safeMax > 0 ? Math.max(0, Math.min(1, safeVal / safeMax)) : 0;
            // Perceptual hybrid scale (linear + sqrt + floor) keeps low values readable beside spikes
            const pct =
              safeVal > 0
                ? Math.max(14, Math.min(100, Math.round(ratio * 42 + Math.sqrt(ratio) * 58)))
                : 0;
            const isHovered = activeIndex === index;
            const isDimmed = activeIndex !== null && !isHovered;
            const barColor =
              safeVal > 0
                ? item.color || 'var(--token-semantic-colors-interaction-primary-default)'
                : 'var(--token-semantic-colors-border-default)';

            return (
              <div
                key={`${item.label}-${index}`}
                role="img"
                tabIndex={0}
                aria-label={`${item.label}: ${formatValue(item.value)}`}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
                className="group relative z-10 flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end outline-none"
                style={{
                  gap: 'var(--token-primitive-spacing-1)',
                  opacity: isDimmed ? 0.55 : 1,
                  transitionProperty: 'opacity',
                  transitionDuration: 'var(--token-semantic-motion-duration-normal)',
                }}
              >
                {showValues || isHovered ? (
                  <span
                    className="max-w-full truncate font-semibold tabular-nums"
                    style={{
                      fontSize: 'var(--token-semantic-typography-overline-size)',
                      color: isHovered
                        ? 'var(--token-semantic-colors-text-primary)'
                        : safeVal > 0
                          ? 'var(--token-semantic-colors-text-secondary)'
                          : 'var(--token-semantic-colors-text-tertiary)',
                      fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
                    }}
                  >
                    {safeVal > 0 ? formatValue(item.value) : '0'}
                  </span>
                ) : null}

                <div className="flex w-full min-h-0 flex-1 items-end justify-center">
                  <div
                    className="w-full max-w-8 transition-all"
                    style={{
                      height: safeVal > 0 ? `${pct}%` : '4px',
                      minHeight: safeVal > 0 ? '10px' : '4px',
                      backgroundColor: barColor,
                      borderTopLeftRadius: 'var(--token-semantic-radii-control)',
                      borderTopRightRadius: 'var(--token-semantic-radii-control)',
                      borderBottomLeftRadius:
                        safeVal > 0 ? undefined : 'var(--token-semantic-radii-control)',
                      borderBottomRightRadius:
                        safeVal > 0 ? undefined : 'var(--token-semantic-radii-control)',
                      boxShadow: isHovered ? 'var(--token-semantic-shadows-card)' : undefined,
                      transform: isHovered && safeVal > 0 ? 'scaleY(1.03)' : 'scaleY(1)',
                      transformOrigin: 'bottom',
                      transitionDuration: 'var(--token-semantic-motion-duration-normal)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* X-Axis Labels Row (Isolated from Bar Percentage Height) */}
        <div
          className="flex shrink-0 items-center justify-around gap-2 px-1"
          style={{ paddingTop: 'var(--token-primitive-spacing-1-5)' }}
        >
          {data.map((item, index) => {
            const isHovered = activeIndex === index;
            return (
              <span
                key={`${item.label}-axis-${index}`}
                className="min-w-0 flex-1 truncate text-center font-medium transition-colors"
                style={{
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                  color: isHovered
                    ? 'var(--token-semantic-colors-text-primary)'
                    : 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                {item.label}
              </span>
            );
          })}
        </div>

        {!hasAnyPositive ? (
          <span className="sr-only">{emptyText}</span>
        ) : null}
      </div>
      <figcaption className="sr-only">{caption}</figcaption>
    </figure>
  );
}

export interface DonutChartDatum {
  label: string;
  value: number;
  color: string;
  percentage: number;
}

export interface SimpleDonutProps {
  data: DonutChartDatum[];
  size?: number;
  totalLabel?: string;
  totalValue?: string;
  showLegend?: boolean;
  /** Center a larger responsive ring and wrap its legend at the actual available width. */
  balanced?: boolean;
  caption?: string;
  formatValue?: (value: number) => string;
}

export function SimpleDonut({
  data,
  size = 160,
  totalLabel = 'Total',
  totalValue = '0',
  showLegend = true,
  balanced = false,
  caption = 'Category distribution donut chart',
  formatValue = formatCompactValue,
}: SimpleDonutProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const segments = useMemo(
    () => data.filter((s) => s.value > 0).slice(0, 6),
    [data],
  );
  const total = useMemo(
    () => segments.reduce((sum, s) => sum + s.value, 0),
    [segments],
  );

  if (segments.length === 0 || total <= 0) {
    return (
      <figure aria-label={caption} className="flex flex-col items-center justify-center py-4">
        <div
          className="flex flex-col items-center justify-center rounded-full border p-4 text-center"
          style={{
            width: `${size}px`,
            maxWidth: '100%',
            aspectRatio: '1',
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            borderColor: 'var(--token-semantic-colors-border-subtle)',
          }}
        >
          <AppIcon
            name="pie-chart"
            size={28}
            color="var(--token-semantic-colors-text-tertiary)"
          />
          <Typography variant="caption" color="textSecondary" align="center" className="mt-1">
            No data available
          </Typography>
        </div>
        <figcaption className="sr-only">{caption}</figcaption>
      </figure>
    );
  }

  const baseStrokeWidth = Math.max(14, Math.min(balanced ? 26 : 20, Math.round(size * 0.115)));
  const activeStrokeWidth = baseStrokeWidth + 3;
  const radius = (size - activeStrokeWidth - 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const segmentGap = segments.length > 1 ? 2 : 0;

  const segmentsWithOffsets = segments.reduce<
    Array<{ seg: DonutChartDatum; segLen: number; offset: number; pct: number }>
  >((acc, seg) => {
    const prevSum = acc.reduce((s, item) => s + item.seg.value, 0);
    const fraction = seg.value / total;
    const rawLen = fraction * circumference;
    const segLen = Math.max(0, rawLen - segmentGap);
    const pct = Number.isFinite(seg.percentage) ? seg.percentage : fraction * 100;
    acc.push({
      seg,
      segLen,
      offset: -(prevSum / total) * circumference,
      pct,
    });
    return acc;
  }, []);

  const activeSegment =
    activeIndex !== null && segmentsWithOffsets[activeIndex]
      ? segmentsWithOffsets[activeIndex]
      : null;

  const centerValue = activeSegment
    ? `${Math.round(activeSegment.pct)}%`
    : totalValue;
  const centerLabel = activeSegment ? activeSegment.seg.label : totalLabel;
  const centerSubValue = activeSegment ? formatValue(activeSegment.seg.value) : null;

  return (
    <figure
      aria-label={caption}
      className={balanced ? "flex w-full min-w-0 flex-wrap items-center justify-center gap-5" : "flex w-full min-w-0 flex-col items-center gap-5 sm:flex-row"}
      onMouseLeave={() => setActiveIndex(null)}
    >
      <div
        className="relative shrink-0"
        style={{ width: `${size}px`, maxWidth: '100%', aspectRatio: '1' }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="block h-auto w-full -rotate-90 overflow-visible"
        >
          {/* Base Track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--token-semantic-colors-surface-sunken)"
            strokeWidth={baseStrokeWidth}
          />
          {segmentsWithOffsets.map(({ seg, segLen, offset, pct }, idx) => {
            const isHovered = activeIndex === idx;
            const isDimmed = activeIndex !== null && !isHovered;
            return (
              <circle
                key={`${seg.label}-${idx}`}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isHovered ? activeStrokeWidth : baseStrokeWidth}
                strokeDasharray={`${segLen} ${circumference}`}
                strokeDashoffset={offset}
                className="cursor-pointer transition-all"
                style={{
                  opacity: isDimmed ? 0.35 : 1,
                  transitionDuration: 'var(--token-semantic-motion-duration-normal)',
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                aria-label={`${seg.label}: ${Math.round(pct)}%`}
              />
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
          <span
            className={balanced ? "max-w-full break-all text-base font-extrabold tabular-nums" : "max-w-full truncate text-sm font-extrabold tabular-nums"}
            style={{
              color: 'var(--token-semantic-colors-text-primary)',
              fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
            }}
          >
            {centerValue}
          </span>
          <span
            className="max-w-full truncate font-medium"
            style={{
              fontSize: 'var(--token-semantic-typography-overline-size)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            {centerLabel}
          </span>
          {centerSubValue ? (
            <span
              className="max-w-full truncate font-semibold tabular-nums"
              style={{
                fontSize: 'var(--token-semantic-typography-overline-size)',
                color: 'var(--token-semantic-colors-text-tertiary)',
                fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
              }}
            >
              {centerSubValue}
            </span>
          ) : null}
        </div>
      </div>

      {showLegend ? (
        <ul className={balanced ? "w-full min-w-0 max-w-[22rem] flex-[1_1_11rem] space-y-1" : "w-full min-w-0 flex-1 space-y-1"}>
          {segmentsWithOffsets.map(({ seg, pct }, idx) => {
            const isHovered = activeIndex === idx;
            const isDimmed = activeIndex !== null && !isHovered;
            return (
              <li key={`${seg.label}-legend-${idx}`}>
                <button
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onFocus={() => setActiveIndex(idx)}
                  onBlur={() => setActiveIndex(null)}
                  className={balanced ? "flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-2 py-1 text-left transition-colors focus-visible:outline-2" : "flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-1 text-left transition-colors"}
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    backgroundColor: isHovered
                      ? 'var(--token-semantic-colors-surface-sunken)'
                      : 'transparent',
                    opacity: isDimmed ? 0.6 : 1,
                    fontSize: 'var(--token-semantic-typography-caption-size)',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-block shrink-0 rounded-full"
                      style={{
                        width: 'var(--token-primitive-spacing-2-5)',
                        height: 'var(--token-primitive-spacing-2-5)',
                        backgroundColor: seg.color,
                      }}
                    />
                    <span
                      className="truncate font-medium"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      {seg.label}
                    </span>
                  </div>
                  <span
                    className="shrink-0 font-bold tabular-nums"
                    style={{
                      color: isHovered
                        ? 'var(--token-semantic-colors-text-primary)'
                        : 'var(--token-semantic-colors-text-secondary)',
                      fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
                    }}
                  >
                    {Math.round(pct)}%
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <figcaption className="sr-only">{caption}</figcaption>
    </figure>
  );
}// 'use client';

// import React from 'react';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Typography } from '@/design-system/components/Typography';

// export interface BarChartDatum {
//   label: string;
//   value: number;
//   color?: string;
// }

// export interface SimpleBarChartProps {
//   data: BarChartDatum[];
//   maxValue?: number;
//   height?: number;
//   showValues?: boolean;
//   caption?: string;
// }

// function formatCompactValue(value: number): string {
//   if (value >= 10_000_000) return `${(value / 10_000_000).toFixed(1)}Cr`;
//   if (value >= 100_000) return `${(value / 100_000).toFixed(1)}L`;
//   if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
//   return String(Math.round(value));
// }

// export function SimpleBarChart({
//   data,
//   maxValue,
//   height = 160,
//   showValues = true,
//   caption = 'Spending bar chart',
// }: SimpleBarChartProps) {
//   const max = maxValue || Math.max(...data.map((d) => d.value), 1);

//   return (
//     <figure aria-label={caption} className="w-full">
//       <div
//         className="w-full flex items-end justify-around gap-2"
//         style={{ height: `${height}px` }}
//       >
//         {data.map((item, index) => {
//           const ratio = max > 0 ? Math.max(0, Math.min(1, item.value / max)) : 0;
//           // Perceptual hybrid scale (linear + sqrt + floor) keeps low months readable beside large spikes
//           const pct =
//             item.value > 0
//               ? Math.max(16, Math.min(78, Math.round(ratio * 32 + Math.sqrt(ratio) * 46)))
//               : 4;
//           const color =
//             item.value > 0
//               ? item.color || 'var(--token-semantic-colors-interaction-primary-default)'
//               : 'var(--token-semantic-colors-border-default)';

//           return (
//             <div
//               key={`${item.label}-${index}`}
//               className="flex-1 flex flex-col items-center justify-end h-full min-w-0"
//               style={{ gap: 'var(--token-primitive-spacing-1)' }}
//             >
//               {showValues ? (
//                 <span
//                   className="text-xs font-semibold truncate"
//                   style={{
//                     color:
//                       item.value > 0
//                         ? 'var(--token-semantic-colors-text-secondary)'
//                         : 'var(--token-semantic-colors-text-tertiary)',
//                     fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
//                   }}
//                 >
//                   {item.value > 0 ? formatCompactValue(item.value) : '0'}
//                 </span>
//               ) : null}
//               <div
//                 className="w-full max-w-8 transition-all"
//                 style={{
//                   height: item.value > 0 ? `${pct}%` : '4px',
//                   minHeight: item.value > 0 ? '14px' : '4px',
//                   backgroundColor: color,
//                   borderTopLeftRadius: 'var(--token-semantic-radii-control)',
//                   borderTopRightRadius: 'var(--token-semantic-radii-control)',
//                   borderBottomLeftRadius: item.value > 0 ? undefined : 'var(--token-semantic-radii-control)',
//                   borderBottomRightRadius: item.value > 0 ? undefined : 'var(--token-semantic-radii-control)',
//                   transitionDuration: 'var(--token-semantic-motion-duration-normal)',
//                 }}
//               />
//               <span
//                 className="text-xs font-medium truncate max-w-full"
//                 style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//               >
//                 {item.label}
//               </span>
//             </div>
//           );
//         })}
//       </div>
//       <figcaption className="sr-only">{caption}</figcaption>
//     </figure>
//   );
// }

// export interface DonutChartDatum {
//   label: string;
//   value: number;
//   color: string;
//   percentage: number;
// }

// export interface SimpleDonutProps {
//   data: DonutChartDatum[];
//   size?: number;
//   totalLabel?: string;
//   totalValue?: string;
//   showLegend?: boolean;
//   caption?: string;
// }

// export function SimpleDonut({
//   data,
//   size = 160,
//   totalLabel = 'Total',
//   totalValue = '0',
//   showLegend = true,
//   caption = 'Category distribution donut chart',
// }: SimpleDonutProps) {
//   const segments = data.slice(0, 6).filter((s) => s.value > 0);
//   const total = segments.reduce((sum, s) => sum + s.value, 0);

//   if (segments.length === 0 || total <= 0) {
//     return (
//       <div className="flex flex-col items-center justify-center py-4">
//         <div
//           className="rounded-full border flex flex-col items-center justify-center p-4 text-center"
//           style={{
//             width: `${size}px`,
//             height: `${size}px`,
//             backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//             borderColor: 'var(--token-semantic-colors-border-default)',
//           }}
//         >
//           <AppIcon
//             name="pie-chart"
//             size={28}
//             color="var(--token-semantic-colors-text-tertiary)"
//           />
//           <Typography variant="caption" color="textSecondary" align="center" className="mt-1">
//             No data available
//           </Typography>
//         </div>
//       </div>
//     );
//   }

//   const strokeWidth = 18;
//   const radius = (size - strokeWidth) / 2;
//   const circumference = 2 * Math.PI * radius;
//   const segmentsWithOffsets = segments.reduce<
//     Array<{ seg: DonutChartDatum; segLen: number; offset: number }>
//   >((acc, seg) => {
//     const prevSum = acc.reduce((s, item) => s + item.seg.value, 0);
//     const fraction = seg.value / total;
//     acc.push({
//       seg,
//       segLen: fraction * circumference,
//       offset: -(prevSum / total) * circumference,
//     });
//     return acc;
//   }, []);

//   return (
//     <figure aria-label={caption} className="flex flex-col sm:flex-row items-center gap-6">
//       <div className="relative shrink-0" style={{ width: `${size}px`, height: `${size}px` }}>
//         <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
//           {segmentsWithOffsets.map(({ seg, segLen, offset }, idx) => (
//             <circle
//               key={`${seg.label}-${idx}`}
//               cx={size / 2}
//               cy={size / 2}
//               r={radius}
//               fill="none"
//               stroke={seg.color}
//               strokeWidth={strokeWidth}
//               strokeDasharray={`${segLen} ${circumference}`}
//               strokeDashoffset={offset}
//             />
//           ))}
//         </svg>
//         <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
//           <span
//             className="text-sm font-extrabold"
//             style={{
//               color: 'var(--token-semantic-colors-text-primary)',
//               fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
//             }}
//           >
//             {totalValue}
//           </span>
//           <span
//             className="text-xs font-medium"
//             style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//           >
//             {totalLabel}
//           </span>
//         </div>
//       </div>

//       {showLegend ? (
//         <ul className="flex-1 w-full space-y-2">
//           {segments.map((seg, idx) => (
//             <li key={`${seg.label}-legend-${idx}`} className="flex items-center justify-between gap-2 text-xs">
//               <div className="flex items-center gap-2 min-w-0">
//                 <span
//                   aria-hidden="true"
//                   className="inline-block rounded-full shrink-0"
//                   style={{
//                     width: 'var(--token-primitive-spacing-2-5)',
//                     height: 'var(--token-primitive-spacing-2-5)',
//                     backgroundColor: seg.color,
//                   }}
//                 />
//                 <span
//                   className="font-medium truncate"
//                   style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//                 >
//                   {seg.label}
//                 </span>
//               </div>
//               <span
//                 className="font-bold shrink-0"
//                 style={{
//                   color: 'var(--token-semantic-colors-text-secondary)',
//                   fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
//                 }}
//               >
//                 {Math.round(seg.percentage)}%
//               </span>
//             </li>
//           ))}
//         </ul>
//       ) : null}
//       <figcaption className="sr-only">{caption}</figcaption>
//     </figure>
//   );
// }
