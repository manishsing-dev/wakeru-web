'use client';

import React, { useId } from 'react';
import { themePresets, type ThemePreset } from '@/design-system/tokens/generated';
import { useTheme } from './ThemeProvider';

const themeLabels: Record<ThemePreset, string> = {
  light: 'Light',
  dark: 'Dark',
  midnight: 'Midnight',
  ocean: 'Ocean',
  sunset: 'Sunset',
  forest: 'Forest',
  monochrome: 'Monochrome',
  rose: 'Rose',
  gold: 'Gold',
  aurora: 'Aurora',
  obsidian: 'Obsidian',
  emerald: 'Emerald',
  amethyst: 'Amethyst',
  titanium: 'Titanium',
  retreat: 'Emerald Retreat',
  'retreat-dark': 'Emerald Retreat · Night',
};

export function ThemeSwitcher() {
  const selectId = useId();
  const { theme, setTheme } = useTheme();

  return (
    <label
      htmlFor={selectId}
      className="flex flex-col gap-1.5 font-semibold"
      style={{
        fontSize: 'var(--token-semantic-typography-caption-size)',
        color: 'var(--token-semantic-colors-text-secondary)',
      }}
    >
      <span>Color preset</span>
      <select
        id={selectId}
        value={theme}
        onChange={(event) => {
          const preset = themePresets.find(
            (candidate) => candidate === event.currentTarget.value,
          );
          if (preset) setTheme(preset);
        }}
        className="w-full border px-3 font-medium transition-colors"
        style={{
          minHeight: 'var(--token-semantic-sizes-touch-target-min)',
          borderRadius: 'var(--token-semantic-radii-control)',
          borderColor: 'var(--token-component-colors-input-border)',
          backgroundColor: 'var(--token-component-colors-input-background)',
          color: 'var(--token-component-colors-input-text)',
          fontSize: 'var(--token-semantic-typography-body-size)',
        }}
      >
        {themePresets.map((preset) => (
          <option key={preset} value={preset}>
            {themeLabels[preset]}
          </option>
        ))}
      </select>
    </label>
  );
}// 'use client';

// import { themePresets, type ThemePreset } from '@/design-system/tokens/generated';
// import { useTheme } from './ThemeProvider';

// const themeLabels: Record<ThemePreset, string> = {
//   light: 'Light',
//   dark: 'Dark',
//   midnight: 'Midnight',
//   ocean: 'Ocean',
//   sunset: 'Sunset',
//   forest: 'Forest',
//   monochrome: 'Monochrome',
//   rose: 'Rose',
//   gold: 'Gold',
//   aurora: 'Aurora',
//   obsidian: 'Obsidian',
//   emerald: 'Emerald',
//   amethyst: 'Amethyst',
//   titanium: 'Titanium',
// };

// export function ThemeSwitcher() {
//   const { theme, setTheme } = useTheme();
//   return (
//     <label
//       htmlFor="wakeru-theme-preset"
//       className="flex flex-col gap-1 font-semibold text-primary"
//     >
//       <span>Color preset</span>
//       <select
//         id="wakeru-theme-preset"
//         value={theme}
//         onChange={(event) => {
//           const preset = themePresets.find((candidate) => candidate === event.currentTarget.value);
//           if (preset) setTheme(preset);
//         }}
//         className="w-full rounded-md border border-default bg-surface-elevated px-3 py-2 text-primary focus:outline-none focus:ring-1"
//       >
//         {themePresets.map((preset) => (
//           <option key={preset} value={preset}>
//             {themeLabels[preset]}
//           </option>
//         ))}
//       </select>
//     </label>
//   );
// }
