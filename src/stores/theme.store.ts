import { create } from 'zustand';
import { authApi } from '@/api/auth';
import { themePresets, type ThemePreset } from '@/design-system/tokens/generated';
import {
  DEFAULT_BACKGROUND_PATTERN,
  normalizeBackgroundPattern,
  type BackgroundPatternPreferences,
} from '@/components/background-patterns/PatternConfig';
import {
  applyLandingAccentToDom,
  DEFAULT_LANDING_ACCENT,
  isLandingAccent,
  type LandingAccent,
} from '@/features/appearance/landingAccents';

export type ThemeMode = 'light' | 'dark' | 'system';
export type BackgroundType = 'color' | 'image' | 'video';
export type CardStyle = 'solid' | 'glass' | 'soft' | 'outlined';
export type CardSurfaceStyle = CardStyle;
export type FontPreset = 'system' | 'rounded' | 'serif' | 'mono';
export interface ImagePosition {
  x: number;
  y: number;
  scale: number;
}

export const THEME_PRESET_STORAGE_KEY = 'wakeru-theme-preset';

export const THEME_PRESET_META: Record<
  ThemePreset,
  { name: string; emoji: string; description: string; isDark: boolean }
> = {
  light: {
    name: 'Clean Light',
    emoji: '☀️',
    description: 'Crisp daylight white with emerald accent',
    isDark: false,
  },
  dark: {
    name: 'AMOLED Mint',
    emoji: '🌑',
    description: 'True pitch-black OLED canvas with mint accent',
    isDark: true,
  },
  midnight: {
    name: 'Midnight Indigo',
    emoji: '🌌',
    description: 'Near-black slate onyx with indigo accent',
    isDark: true,
  },
  ocean: {
    name: 'Ocean Breeze',
    emoji: '🌊',
    description: 'Serene seafoam & steel-blue accent',
    isDark: false,
  },
  sunset: {
    name: 'Sunset Horizon',
    emoji: '🌅',
    description: 'Sunlit sandstone & desert ember',
    isDark: false,
  },
  forest: {
    name: 'Forest Canopy',
    emoji: '🌲',
    description: 'Calming botanical sage & moss',
    isDark: false,
  },
  monochrome: {
    name: 'Nordic Monochrome',
    emoji: '◻️',
    description: 'Pure Swiss grayscale daylight minimal',
    isDark: false,
  },
  rose: {
    name: 'Warm Rose',
    emoji: '🌸',
    description: 'Soft silk coral & warm blush',
    isDark: false,
  },
  gold: {
    name: 'Royal Gold',
    emoji: '✨',
    description: 'Warm ivory surface with deep champagne gold',
    isDark: false,
  },
  aurora: {
    name: 'Northern Aurora',
    emoji: '✨',
    description: 'Mint frost & glowing teal breeze',
    isDark: false,
  },
  obsidian: {
    name: 'Obsidian Gold',
    emoji: '👑',
    description: 'Ultra-deep OLED black with champagne gold',
    isDark: true,
  },
  emerald: {
    name: 'Cyber Emerald',
    emoji: '💎',
    description: 'Alpine obsidian with luminous mint glow',
    isDark: true,
  },
  amethyst: {
    name: 'Royal Amethyst',
    emoji: '🔮',
    description: 'Imperial midnight velvet with electric violet',
    isDark: true,
  },
  retreat: {
    name: 'Emerald Retreat',
    emoji: '🌿',
    description: 'Botanical green, sage, ivory and brushed gold',
    isDark: false,
  },
  'retreat-dark': {
    name: 'Emerald Retreat · Night',
    emoji: '🌙',
    description: 'Deep evergreen, muted sage and warm gold',
    isDark: true,
  },
  titanium: {
    name: 'Studio Titanium',
    emoji: '⚡',
    description: 'Max-contrast studio white with cobalt slate',
    isDark: false,
  },
};

const PRESETS_ORDER: readonly ThemePreset[] = themePresets;

function isValidThemePreset(val: unknown): val is ThemePreset {
  return (
    typeof val === 'string' &&
    (themePresets as readonly string[]).includes(val)
  );
}

function getSystemIsDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveIsDark(mode: ThemeMode, preset?: ThemePreset): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (preset && preset !== 'light' && preset !== 'dark') {
    return THEME_PRESET_META[preset]?.isDark ?? getSystemIsDark();
  }
  return getSystemIsDark();
}

function getLuminance(hex: string): number {
  if (!hex || typeof hex !== 'string') return 0;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0;
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function isSafeFontColor(
  fontHex: string,
  isDarkSurface: boolean,
): boolean {
  const lum = getLuminance(fontHex);
  return isDarkSurface ? lum >= 0.45 : lum <= 0.5;
}

export function isSafeBackgroundColor(
  bgHex: string | null | undefined,
  isDarkSurface: boolean,
): boolean {
  if (!bgHex || typeof bgHex !== 'string') return false;
  const clean = bgHex.trim().replace('#', '');
  if (clean.length !== 6) return false;
  const lum = getLuminance(bgHex);
  return isDarkSurface ? lum <= 0.45 : lum >= 0.25;
}

function readStr(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStr(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage failures
  }
}

function readNum(key: string, fallback: number): number {
  const raw = readStr(key);
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isFinite(num) ? num : fallback;
}

function applyThemeToDom(state: {
  mode: ThemeMode;
  preset: ThemePreset;
  isDark: boolean;
  fontPreset: FontPreset;
  cardStyle: CardStyle;
}): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const effectivePreset: ThemePreset =
    state.mode === 'system' &&
    (state.preset === 'light' || state.preset === 'dark')
      ? state.isDark
        ? 'dark'
        : 'light'
      : state.preset;
  root.dataset.theme = effectivePreset;
  root.dataset.cardStyle = state.cardStyle;
  root.dataset.fontPreset = state.fontPreset;
  root.style.colorScheme = state.isDark ? 'dark' : 'light';
  writeStr(THEME_PRESET_STORAGE_KEY, effectivePreset);
}

function applyPatternToDom(pattern: BackgroundPatternPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.bgPattern = pattern.enabled ? 'on' : 'off';
  root.dataset.bgPatternStyle = pattern.style;
}

export interface BackendAppearancePayload {
  themePreset?: ThemePreset | string;
  fontPreset?: FontPreset | string;
  cardStyle?: CardStyle | string;
  cardSurfaceStyle?: CardStyle | string;
  backgroundType?: BackgroundType | string;
  backgroundColor?: string | null;
  fontColor?: string | null;
  backgroundImage?: string | null;
  backgroundVideo?: string | null;
  backgroundBlur?: number;
  backgroundImagePosition?: ImagePosition;
  backgroundPattern?: Partial<BackgroundPatternPreferences> | null;
  seasonalThemesEnabled?: boolean;
}

export interface ThemeStore {
  mode: ThemeMode;
  preset: ThemePreset;
  isDark: boolean;
  fontPreset: FontPreset;
  cardStyle: CardStyle;
  cardStyleExplicit: boolean;
  backgroundType: BackgroundType;
  backgroundColor: string | null;
  fontColor: string | null;
  backgroundImage: string | null;
  backgroundVideo: string | null;
  backgroundBlur: number;
  backgroundImagePosition: ImagePosition;
  backgroundPattern: BackgroundPatternPreferences;
  backgroundPatternLoaded: boolean;
  backgroundPatternOwnerId: string | null;
  seasonalThemesEnabled: boolean;
  landingAccent: LandingAccent;

  setMode: (mode: ThemeMode) => void;
  setPreset: (preset: ThemePreset) => void;
  setLandingAccent: (accent: LandingAccent) => void;
  setFontPreset: (font: FontPreset) => void;
  setCardStyle: (style: CardStyle) => void;
  toggleTheme: () => void;
  syncWithSystem: () => void;
  cyclePreset: () => void;
  setBackgroundType: (type: BackgroundType) => void;
  setBackgroundColor: (color: string | null) => void;
  setFontColor: (color: string | null) => void;
  setBackgroundImage: (image: string | null) => void;
  setBackgroundVideo: (video: string | null) => void;
  setBackgroundBlur: (blur: number) => void;
  setBackgroundImagePosition: (position: ImagePosition) => void;
  setBackgroundPattern: (
    pattern: BackgroundPatternPreferences,
    options?: { sync?: boolean; userId?: string | null },
  ) => void;
  setSeasonalThemesEnabled: (enabled: boolean, options?: { sync?: boolean }) => void;
  resetAccountPatternState: () => void;
  resetToDefaults: () => void;
  rehydrateFromStorage: () => void;
  hydrateFromBackend: (
    appearance?: BackendAppearancePayload,
    themeMode?: ThemeMode,
    options?: { userId?: string | null },
  ) => void;
}

let syncTimeout: ReturnType<typeof setTimeout> | null = null;
export const cancelThemePreferenceSync = () => {
  if (syncTimeout) {
    clearTimeout(syncTimeout);
    syncTimeout = null;
  }
};

const syncWithBackend = (state: ThemeStore) => {
  cancelThemePreferenceSync();
  if (typeof window === 'undefined') return;
  syncTimeout = setTimeout(() => {
    void authApi
      .updatePreferences({
        theme: state.mode,
        appearance: {
          themePreset: state.preset,
          fontPreset: state.fontPreset,
          cardStyle: state.cardStyle,
          cardSurfaceStyle: state.cardStyle,
          backgroundType: state.backgroundType,
          backgroundColor: state.backgroundColor,
          fontColor: state.fontColor,
          backgroundImage: state.backgroundImage,
          backgroundVideo: state.backgroundVideo,
          backgroundBlur: state.backgroundBlur,
          backgroundImagePosition: state.backgroundImagePosition,
          backgroundPattern: state.backgroundPattern,
          seasonalThemesEnabled: state.seasonalThemesEnabled,
        },
      })
      .catch(() => {
        // Ignore preference sync errors when signed out or offline
      });
  }, 1500);
};

function getInitialSnapshot() {
  const modeRaw = readStr('themeMode');
  const mode: ThemeMode =
    modeRaw === 'light' || modeRaw === 'dark' || modeRaw === 'system'
      ? modeRaw
      : 'system';
  const presetRaw = readStr('themePreset') || readStr(THEME_PRESET_STORAGE_KEY);
  const defaultPreset: ThemePreset = resolveIsDark(mode) ? 'dark' : 'light';
  const preset: ThemePreset = isValidThemePreset(presetRaw)
    ? presetRaw
    : defaultPreset;
  const isDark = resolveIsDark(mode, preset);
  const fontRaw = readStr('fontPreset');
  const fontPreset: FontPreset =
    fontRaw === 'rounded' || fontRaw === 'serif' || fontRaw === 'mono'
      ? fontRaw
      : 'system';
  const bgTypeRaw = readStr('backgroundType');
  const backgroundType: BackgroundType =
    bgTypeRaw === 'image' || bgTypeRaw === 'video' ? bgTypeRaw : 'color';
  const cardStyleExplicit = readStr('wakeru-card-style-explicit') === '1';
  const cardRaw = readStr('cardSurfaceStyle') || readStr('cardStyle');
  const cardStyle: CardStyle =
    cardRaw === 'glass' || cardRaw === 'soft' || cardRaw === 'outlined'
      ? cardRaw
      : backgroundType !== 'color' && !cardStyleExplicit
        ? 'glass'
        : 'solid';
  const backgroundColor = readStr('backgroundColor');
  let fontColor = readStr('fontColor');
  if (fontColor && !isSafeFontColor(fontColor, isDark)) {
    writeStr('fontColor', null);
    fontColor = null;
  }
  const backgroundImage = readStr('backgroundImage') || 'cover_1';
  const backgroundVideo = readStr('backgroundVideo');
  const backgroundBlur = readNum('backgroundBlur', 50);
  const landingAccentRaw = readStr('landingAccent');
  const landingAccent = isLandingAccent(landingAccentRaw)
    ? landingAccentRaw
    : DEFAULT_LANDING_ACCENT;
  let backgroundImagePosition: ImagePosition = { x: 0, y: 0, scale: 1 };
  const rawPos = readStr('backgroundImagePosition');
  if (rawPos) {
    try {
      const parsed: unknown = JSON.parse(rawPos);
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as Partial<ImagePosition>;
        backgroundImagePosition = {
          x: typeof obj.x === 'number' ? obj.x : 0,
          y: typeof obj.y === 'number' ? obj.y : 0,
          scale: typeof obj.scale === 'number' ? obj.scale : 1,
        };
      }
    } catch {
      // ignore invalid JSON
    }
  }

  return {
    mode,
    preset,
    isDark,
    fontPreset,
    cardStyle,
    cardStyleExplicit,
    backgroundType,
    backgroundColor: isSafeBackgroundColor(backgroundColor, isDark) ? backgroundColor : null,
    fontColor,
    backgroundImage,
    backgroundVideo,
    backgroundBlur,
    backgroundImagePosition,
    backgroundPattern: { ...DEFAULT_BACKGROUND_PATTERN },
    backgroundPatternLoaded: false,
    backgroundPatternOwnerId: null as string | null,
    seasonalThemesEnabled: readStr('wakeru-seasonal-themes-enabled') !== 'false',
    landingAccent,
  };
}

const initial = getInitialSnapshot();

export const useThemeStore = create<ThemeStore>((set, get) => ({
  ...initial,

  setLandingAccent: (landingAccent) => {
    if (!isLandingAccent(landingAccent)) return;
    writeStr('landingAccent', landingAccent);
    set({ landingAccent });
    applyLandingAccentToDom(landingAccent);
  },

  setMode: (mode) => {
    writeStr('themeMode', mode);
    const isDark = resolveIsDark(mode);
    const newPreset: ThemePreset = isDark ? 'dark' : 'light';
    writeStr('themePreset', newPreset);
    writeStr('fontColor', null);
    writeStr('backgroundColor', null);
    set({ mode, preset: newPreset, isDark, fontColor: null, backgroundColor: null });
    applyThemeToDom({
      mode,
      preset: newPreset,
      isDark,
      fontPreset: get().fontPreset,
      cardStyle: get().cardStyle,
    });
    syncWithBackend(get());
  },

  setPreset: (preset) => {
    if (!isValidThemePreset(preset)) return;
    writeStr('themePreset', preset);
    const meta = THEME_PRESET_META[preset];
    const isDarkPreset = meta ? meta.isDark : true;
    const newMode: ThemeMode = isDarkPreset ? 'dark' : 'light';
    writeStr('themeMode', newMode);
    writeStr('fontColor', null);
    writeStr('backgroundColor', null);
    set({
      preset,
      mode: newMode,
      isDark: isDarkPreset,
      fontColor: null,
      backgroundColor: null,
    });
    applyThemeToDom({
      mode: newMode,
      preset,
      isDark: isDarkPreset,
      fontPreset: get().fontPreset,
      cardStyle: get().cardStyle,
    });
    syncWithBackend(get());
  },

  setFontPreset: (fontPreset) => {
    writeStr('fontPreset', fontPreset);
    set({ fontPreset });
    applyThemeToDom({
      mode: get().mode,
      preset: get().preset,
      isDark: get().isDark,
      fontPreset,
      cardStyle: get().cardStyle,
    });
    syncWithBackend(get());
  },

  setCardStyle: (cardStyle) => {
    writeStr('cardStyle', cardStyle);
    writeStr('cardSurfaceStyle', cardStyle);
    writeStr('wakeru-card-style-explicit', '1');
    set({ cardStyle, cardStyleExplicit: true });
    applyThemeToDom({
      mode: get().mode,
      preset: get().preset,
      isDark: get().isDark,
      fontPreset: get().fontPreset,
      cardStyle,
    });
    syncWithBackend(get());
  },

  toggleTheme: () => {
    const { isDark } = get();
    const newPreset: ThemePreset = isDark ? 'light' : 'dark';
    writeStr('themeMode', newPreset);
    writeStr('themePreset', newPreset);
    writeStr('backgroundColor', null);
    set({ mode: newPreset, preset: newPreset, isDark: !isDark, backgroundColor: null });
    applyThemeToDom({
      mode: newPreset,
      preset: newPreset,
      isDark: !isDark,
      fontPreset: get().fontPreset,
      cardStyle: get().cardStyle,
    });
    syncWithBackend(get());
  },

  syncWithSystem: () => {
    const { mode, preset, fontPreset, cardStyle } = get();
    if (mode === 'system' && (preset === 'light' || preset === 'dark')) {
      const nextIsDark = getSystemIsDark();
      set({ isDark: nextIsDark });
      applyThemeToDom({
        mode: 'system',
        preset,
        isDark: nextIsDark,
        fontPreset,
        cardStyle,
      });
    }
  },

  cyclePreset: () => {
    const { preset } = get();
    const idx = PRESETS_ORDER.indexOf(preset);
    const next = PRESETS_ORDER[(idx + 1) % PRESETS_ORDER.length];
    get().setPreset(next);
  },

  setBackgroundType: (type) => {
    writeStr('backgroundType', type);
    const shouldAutoGlass =
      (type === 'image' || type === 'video') &&
      !get().cardStyleExplicit &&
      get().cardStyle === 'solid';
    if (shouldAutoGlass) {
      writeStr('cardStyle', 'glass');
      writeStr('cardSurfaceStyle', 'glass');
      set({ backgroundType: type, cardStyle: 'glass' });
      applyThemeToDom({
        mode: get().mode,
        preset: get().preset,
        isDark: get().isDark,
        fontPreset: get().fontPreset,
        cardStyle: 'glass',
      });
    } else {
      set({ backgroundType: type });
    }
    syncWithBackend(get());
  },

  setBackgroundColor: (color) => {
    writeStr('backgroundColor', color);
    set({ backgroundColor: color });
    syncWithBackend(get());
  },

  setFontColor: (color) => {
    writeStr('fontColor', color);
    set({ fontColor: color });
    syncWithBackend(get());
  },

  setBackgroundImage: (image) => {
    writeStr('backgroundImage', image);
    set({ backgroundImage: image });
    syncWithBackend(get());
  },

  setBackgroundVideo: (video) => {
    writeStr('backgroundVideo', video);
    set({ backgroundVideo: video });
    syncWithBackend(get());
  },

  setBackgroundBlur: (blur) => {
    writeStr('backgroundBlur', String(blur));
    set({ backgroundBlur: blur });
    syncWithBackend(get());
  },

  setBackgroundImagePosition: (position) => {
    writeStr('backgroundImagePosition', JSON.stringify(position));
    set({ backgroundImagePosition: position });
    syncWithBackend(get());
  },

  setBackgroundPattern: (pattern, options) => {
    const normalized = normalizeBackgroundPattern(pattern);
    set((state) => ({
      backgroundPattern: normalized,
      backgroundPatternLoaded: true,
      backgroundPatternOwnerId:
        options && 'userId' in options
          ? (options.userId ?? null)
          : state.backgroundPatternOwnerId,
    }));
    applyPatternToDom(normalized);
    if (options?.sync) {
      syncWithBackend(get());
    }
  },

  setSeasonalThemesEnabled: (enabled, options) => {
    const normalized = Boolean(enabled);
    writeStr('wakeru-seasonal-themes-enabled', normalized ? 'true' : 'false');
    set({ seasonalThemesEnabled: normalized });
    if (options?.sync !== false) {
      syncWithBackend(get());
    }
  },

  resetAccountPatternState: () => {
    const nextPattern = { ...DEFAULT_BACKGROUND_PATTERN };
    set({
      backgroundPattern: nextPattern,
      backgroundPatternLoaded: false,
      backgroundPatternOwnerId: null,
    });
    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.bgPattern;
      delete document.documentElement.dataset.bgPatternStyle;
    }
  },

  resetToDefaults: () => {
    cancelThemePreferenceSync();
    const keys = [
      'themePreset',
      'themeMode',
      'fontColor',
      'fontPreset',
      'cardStyle',
      'cardSurfaceStyle',
      'wakeru-card-style-explicit',
      'backgroundColor',
      'backgroundImage',
      'backgroundVideo',
      'backgroundBlur',
      'backgroundImagePosition',
      'landingAccent',
    ];
    keys.forEach((k) => writeStr(k, null));

    const defaultMode: ThemeMode = 'system';
    const isDark = getSystemIsDark();
    const defaultPreset: ThemePreset = isDark ? 'dark' : 'light';
    const defaultFont: FontPreset = 'system';
    const defaultCard: CardStyle = 'solid';

    writeStr('themeMode', defaultMode);
    writeStr('themePreset', defaultPreset);
    writeStr('fontPreset', defaultFont);
    writeStr('cardStyle', defaultCard);
    writeStr('backgroundType', 'color');

    set({
      mode: defaultMode,
      preset: defaultPreset,
      isDark,
      fontPreset: defaultFont,
      cardStyle: defaultCard,
      cardStyleExplicit: false,
      fontColor: null,
      backgroundColor: null,
      backgroundImage: 'cover_1',
      backgroundVideo: null,
      backgroundBlur: 50,
      backgroundType: 'color',
      backgroundImagePosition: { x: 0, y: 0, scale: 1 },
      backgroundPattern: { ...DEFAULT_BACKGROUND_PATTERN },
      backgroundPatternLoaded: true,
      landingAccent: DEFAULT_LANDING_ACCENT,
    });

    applyLandingAccentToDom(DEFAULT_LANDING_ACCENT);
    applyPatternToDom(DEFAULT_BACKGROUND_PATTERN);
    applyThemeToDom({
      mode: defaultMode,
      preset: defaultPreset,
      isDark,
      fontPreset: defaultFont,
      cardStyle: defaultCard,
    });
    syncWithBackend(get());
  },

  rehydrateFromStorage: () => {
    const snap = getInitialSnapshot();
    const current = get();
    set({
      ...snap,
      backgroundPattern: current.backgroundPatternLoaded
        ? current.backgroundPattern
        : snap.backgroundPattern,
      backgroundPatternLoaded: current.backgroundPatternLoaded,
      backgroundPatternOwnerId: current.backgroundPatternOwnerId,
    });
    applyLandingAccentToDom(snap.landingAccent);
    applyThemeToDom(snap);
  },

  hydrateFromBackend: (appearance, themeMode, options) => {
    let hasUpdates = false;
    const updates: Partial<ThemeStore> = {};
    let currentMode = get().mode;
    let currentPreset = get().preset;
    let currentFont = get().fontPreset;
    let currentCard = get().cardStyle;

    if (options && 'userId' in options) {
      updates.backgroundPatternOwnerId = options.userId ?? null;
      const resolvedPattern = normalizeBackgroundPattern(
        appearance?.backgroundPattern,
      );
      updates.backgroundPattern = resolvedPattern;
      updates.backgroundPatternLoaded = true;
      applyPatternToDom(resolvedPattern);
      hasUpdates = true;
    }

    if (
      themeMode &&
      (themeMode === 'light' || themeMode === 'dark' || themeMode === 'system')
    ) {
      updates.mode = themeMode;
      currentMode = themeMode;
      writeStr('themeMode', themeMode);
      hasUpdates = true;
    }

    if (appearance) {
      if (isValidThemePreset(appearance.themePreset)) {
        updates.preset = appearance.themePreset;
        currentPreset = appearance.themePreset;
        writeStr('themePreset', appearance.themePreset);
        hasUpdates = true;
      }
      if (
        appearance.fontPreset === 'system' ||
        appearance.fontPreset === 'rounded' ||
        appearance.fontPreset === 'serif' ||
        appearance.fontPreset === 'mono'
      ) {
        updates.fontPreset = appearance.fontPreset;
        currentFont = appearance.fontPreset;
        writeStr('fontPreset', appearance.fontPreset);
        hasUpdates = true;
      }
      const nextCard = appearance.cardSurfaceStyle || appearance.cardStyle;
      if (
        nextCard === 'solid' ||
        nextCard === 'glass' ||
        nextCard === 'soft' ||
        nextCard === 'outlined'
      ) {
        updates.cardStyle = nextCard;
        // A valid backend preference is authoritative across clients. Store both
        // legacy aliases and do not infer glass from a saved solid + wallpaper.
        updates.cardStyleExplicit = true;
        currentCard = nextCard;
        writeStr('cardStyle', nextCard);
        writeStr('cardSurfaceStyle', nextCard);
        writeStr('wakeru-card-style-explicit', '1');
        hasUpdates = true;
      }
      if (
        appearance.backgroundType === 'color' ||
        appearance.backgroundType === 'image' ||
        appearance.backgroundType === 'video'
      ) {
        updates.backgroundType = appearance.backgroundType;
        writeStr('backgroundType', appearance.backgroundType);
        hasUpdates = true;
      }
      if (appearance.backgroundColor !== undefined) {
        const nextIsDark = resolveIsDark(currentMode, currentPreset);
        const safeBg = isSafeBackgroundColor(appearance.backgroundColor, nextIsDark)
          ? appearance.backgroundColor
          : null;
        updates.backgroundColor = safeBg;
        writeStr('backgroundColor', safeBg);
        hasUpdates = true;
      }
      if (appearance.fontColor !== undefined) {
        let safeFont = appearance.fontColor;
        if (
          safeFont &&
          !isSafeFontColor(safeFont, resolveIsDark(currentMode, currentPreset))
        ) {
          safeFont = null;
        }
        updates.fontColor = safeFont;
        writeStr('fontColor', safeFont);
        hasUpdates = true;
      }
      if (appearance.backgroundImage !== undefined) {
        updates.backgroundImage = appearance.backgroundImage;
        writeStr('backgroundImage', appearance.backgroundImage);
        hasUpdates = true;
      }
      if (appearance.backgroundVideo !== undefined) {
        updates.backgroundVideo = appearance.backgroundVideo;
        writeStr('backgroundVideo', appearance.backgroundVideo);
        hasUpdates = true;
      }
      if (typeof appearance.backgroundBlur === 'number') {
        updates.backgroundBlur = appearance.backgroundBlur;
        writeStr('backgroundBlur', String(appearance.backgroundBlur));
        hasUpdates = true;
      }
      if (appearance.backgroundImagePosition !== undefined) {
        updates.backgroundImagePosition = appearance.backgroundImagePosition;
        writeStr(
          'backgroundImagePosition',
          JSON.stringify(appearance.backgroundImagePosition),
        );
        hasUpdates = true;
      }
      if (appearance.backgroundPattern !== undefined) {
        const normalizedPattern = normalizeBackgroundPattern(
          appearance.backgroundPattern,
        );
        updates.backgroundPattern = normalizedPattern;
        updates.backgroundPatternLoaded = true;
        applyPatternToDom(normalizedPattern);
        hasUpdates = true;
      }
      if (typeof appearance.seasonalThemesEnabled === 'boolean') {
        updates.seasonalThemesEnabled = appearance.seasonalThemesEnabled;
        writeStr(
          'wakeru-seasonal-themes-enabled',
          appearance.seasonalThemesEnabled ? 'true' : 'false',
        );
        hasUpdates = true;
      }
    }

    if (hasUpdates) {
      const nextIsDark = resolveIsDark(currentMode, currentPreset);
      updates.isDark = nextIsDark;
      set(updates);
      applyThemeToDom({
        mode: currentMode,
        preset: currentPreset,
        isDark: nextIsDark,
        fontPreset: currentFont,
        cardStyle: currentCard,
      });
    }
  },
}));
