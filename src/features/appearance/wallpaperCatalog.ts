import { BACKGROUND_IMAGE_MAP, WAKERU_MOUNTAIN_WALLPAPER_ID, WAKERU_MOUNTAIN_WALLPAPER } from '@/constants/backgroundImages';

export type WallpaperGroup = 'Wakeru originals' | 'Nature' | 'Abstract' | 'City & water' | 'Original collection';
const labels: Record<string, string> = {
  [WAKERU_MOUNTAIN_WALLPAPER_ID]: 'Wakeru Mountain Night',
  cover_80: 'Travel escape', cover_81: 'Digital blue', cover_82: 'Purple atmosphere',
  cover_83: 'Pastel sphere', cover_84: 'Fluid geometry', cover_85: 'Fire and blue',
  cover_86: 'Fluid color', cover_87: 'Light trails', cover_88: 'Gradient droplets',
  cover_89: 'Black sand', cover_90: 'City raindrops', cover_91: 'Rain on glass',
  cover_92: 'Rippled water', cover_93: 'Rainbow droplets', cover_94: 'Mountain sunrise',
  cover_95: 'Autumn road', cover_96: 'Quiet woodland', cover_97: 'River gorge',
  cover_98: 'Norway coast', cover_99: 'Bridge reflection', cover_100: 'Open landscape',
};
function groupFor(id: string): WallpaperGroup {
  if (id === WAKERU_MOUNTAIN_WALLPAPER_ID) return 'Wakeru originals';
  const n = Number(id.split('_')[1]);
  if (n >= 94 || n === 80) return 'Nature';
  if (n >= 90) return 'City & water';
  if (n >= 81) return 'Abstract';
  return 'Original collection';
}
export const WALLPAPER_GROUPS: WallpaperGroup[] = ['Wakeru originals', 'Nature', 'Abstract', 'City & water', 'Original collection'];
export const WALLPAPER_CATALOG = Object.entries(BACKGROUND_IMAGE_MAP).map(([id, url]) => ({
  id, url, label: labels[id] ?? `Original wallpaper ${id.split('_')[1]}`, group: groupFor(id),
})).sort((a, b) => WALLPAPER_GROUPS.indexOf(a.group) - WALLPAPER_GROUPS.indexOf(b.group));
export function wallpaperPreviewUrl(url: string) {
  if (url === WAKERU_MOUNTAIN_WALLPAPER) return '/wallpapers/wakeru-mountain-night-thumb.webp';
  // Pexels supports a width parameter. Keep stored keys & original URLs intact.
  if (!url.startsWith('https://images.pexels.com/')) return url;
  const thumbnail = new URL(url);
  thumbnail.searchParams.set('auto', 'compress');
  thumbnail.searchParams.set('cs', 'tinysrgb');
  thumbnail.searchParams.set('w', '640');
  return thumbnail.toString();
}
