'use client';

import React from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Award,
  Banknote,
  BarChart2,
  Barcode,
  BedDouble,
  Bell,
  Briefcase,
  Building2,
  Bus,
  Calendar,
  Camera,
  Car,
  CarTaxiFront,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDot,
  CircleMinus,
  Clock,
  Coffee,
  Compass,
  Copy,
  CreditCard,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  Filter,
  Flame,
  Footprints,
  Globe,
  Grid,
  Heart,
  HeartPulse,
  HelpCircle,
  Home,
  Hotel,
  Image as ImageIcon,
  Info,
  KeyRound,
  Layers,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  Mail,
  Map as MapIcon,
  MapPin,
  Menu,
  Moon,
  MoreHorizontal,
  Navigation,
  Package,
  PaintBucket,
  Palette,
  Pencil,
  Phone,
  PieChart,
  Plane,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  PlusCircle,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Ship,
  ShoppingBag,
  Sliders,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Sun,
  Table2,
  Tag,
  Tags,
  Ticket,
  Train,
  TrainFront,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  User,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  Wallet,
  X,
  XCircle,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export type AppIconName =
  | 'plane'
  | 'plane-takeoff'
  | 'plane-landing'
  | 'train'
  | 'train-front'
  | 'bus'
  | 'car-taxi-front'
  | 'ship'
  | 'key-round'
  | 'bed-double'
  | 'barcode'
  | 'compass'
  | 'receipt'
  | 'wallet'
  | 'users'
  | 'user'
  | 'user-plus'
  | 'user-check'
  | 'map-pin'
  | 'calendar'
  | 'plus'
  | 'plus-circle'
  | 'circle-plus'
  | 'check'
  | 'x'
  | 'circle-x'
  | 'sparkles'
  | 'arrow-right'
  | 'arrow-left'
  | 'arrow-up'
  | 'arrow-down'
  | 'arrow-up-down'
  | 'arrow-left-right'
  | 'arrow-up-right'
  | 'arrow-down-left'
  | 'credit-card'
  | 'pie-chart'
  | 'file-text'
  | 'share-2'
  | 'qr-code'
  | 'clock'
  | 'trash'
  | 'trash-2'
  | 'edit'
  | 'pencil'
  | 'filter'
  | 'search'
  | 'alert-circle'
  | 'circle-alert'
  | 'triangle-alert'
  | 'check-circle'
  | 'circle-check'
  | 'external-link'
  | 'copy'
  | 'chevron-right'
  | 'chevron-left'
  | 'chevron-down'
  | 'chevron-up'
  | 'phone'
  | 'tag'
  | 'tags'
  | 'dollar-sign'
  | 'sun'
  | 'moon'
  | 'briefcase'
  | 'camera'
  | 'refresh-cw'
  | 'download'
  | 'info'
  | 'grid'
  | 'home'
  | 'bell'
  | 'banknote'
  | 'mail'
  | 'award'
  | 'bar-chart-2'
  | 'store'
  | 'shield-check'
  | 'palette'
  | 'lock'
  | 'log-out'
  | 'menu'
  | 'sliders'
  | 'help-circle'
  | 'utensils'
  | 'coffee'
  | 'hotel'
  | 'car'
  | 'zap'
  | 'shopping-bag'
  | 'heart-pulse'
  | 'map'
  | 'eye'
  | 'eye-off'
  | 'star'
  | 'heart'
  | 'settings'
  | 'smartphone'
  | 'image'
  | 'film'
  | 'layers'
  | 'layout-grid'
  | 'list'
  | 'table-2'
  | 'paint-bucket'
  | 'navigation'
  | 'building'
  | 'globe'
  | 'flame'
  | 'trending-up'
  | 'trending-down'
  | 'activity'
  | 'send'
  | 'more-horizontal'
  | 'ticket'
  | 'google'
  | 'apple'
  | (string & {});

const LEGACY_NAME_MAP: Record<string, string> = {
  'account-group': 'users',
  'map-marker-path': 'navigation',
  'silverware-fork-knife': 'utensils',
  taxi: 'car-taxi-front',
  cab: 'car-taxi-front',
  train: 'train-front',
  bus: 'bus',
  ferry: 'ship',
  'car-rental': 'key-round',
  'currency-usd': 'dollar-sign',
  checkmark: 'check',
  'check-circle-2': 'check-circle',
  'checkmark-circle': 'check-circle',
  'checkmark-circle-outline': 'check-circle',
  close: 'x',
  'close-circle': 'circle-x',
  add: 'plus',
  'add-circle-outline': 'plus-circle',
  airplane: 'plane',
  person: 'user',
  'person-add': 'user-plus',
  people: 'users',
  call: 'phone',
  navigate: 'navigation',
  'arrow-forward': 'arrow-right',
  'arrow-back': 'arrow-left',
  'chevron-forward': 'chevron-right',
  'chevron-back': 'chevron-left',
  'share-social': 'share-2',
  share: 'share-2',
  document: 'file-text',
  'document-text': 'file-text',
  'document-outline': 'file-text',
  location: 'map-pin',
  cash: 'banknote',
  card: 'credit-card',
  pricetag: 'tag',
  pricetags: 'tags',
  restaurant: 'utensils',
  bed: 'hotel',
  business: 'building',
  bag: 'shopping-bag',
  walk: 'footprints',
  time: 'clock',
  boat: 'ship',
  'swap-horizontal': 'arrow-left-right',
  'alert-triangle': 'triangle-alert',
  'information-circle': 'info',
  checkbox: 'check-square',
  create: 'pencil',
  'trash-bin': 'trash-2',
  'color-palette': 'palette',
  'color-palette-outline': 'palette',
  'color-wand': 'sparkles',
  'color-wand-outline': 'sparkles',
  'phone-portrait': 'smartphone',
  'phone-portrait-outline': 'smartphone',
  sunny: 'sun',
  'sunny-outline': 'sun',
  'moon-outline': 'moon',
  brush: 'paint-bucket',
  'brush-outline': 'paint-bucket',
  'save-outline': 'check',
  save: 'check',
  images: 'image',
  'images-outline': 'image',
  'film-outline': 'film',
  'layers-outline': 'layers',
  'image-outline': 'image',
  'eye-outline': 'eye',
  'eye-off-outline': 'eye-off',
  refresh: 'refresh-cw',
  'refresh-outline': 'refresh-cw',
  'remove-circle-outline': 'circle-minus',
  'settings-outline': 'settings',
  'search-outline': 'search',
  'heart-outline': 'heart',
  'star-outline': 'star',
};

const ICON_MAP: Record<string, LucideIcon> = {
  activity: Activity,
  'alert-circle': AlertCircle,
  'circle-alert': AlertCircle,
  'triangle-alert': AlertTriangle,
  'arrow-down': ArrowDown,
  'arrow-down-left': ArrowDownLeft,
  'arrow-left': ArrowLeft,
  'arrow-left-right': ArrowLeftRight,
  'arrow-right': ArrowRight,
  'arrow-up': ArrowUp,
  'arrow-up-down': ArrowUpDown,
  'arrow-up-right': ArrowUpRight,
  award: Award,
  banknote: Banknote,
  'bar-chart-2': BarChart2,
  barcode: Barcode,
  'bed-double': BedDouble,
  bell: Bell,
  briefcase: Briefcase,
  building: Building2,
  bus: Bus,
  calendar: Calendar,
  camera: Camera,
  car: Car,
  'car-taxi-front': CarTaxiFront,
  check: Check,
  'check-circle': CheckCircle2,
  'circle-check': CheckCircle2,
  'check-square': CheckSquare,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-up': ChevronUp,
  'circle-dot': CircleDot,
  'circle-minus': CircleMinus,
  'circle-x': XCircle,
  clock: Clock,
  coffee: Coffee,
  compass: Compass,
  copy: Copy,
  'credit-card': CreditCard,
  'dollar-sign': DollarSign,
  download: Download,
  edit: Edit3,
  'external-link': ExternalLink,
  eye: Eye,
  'eye-off': EyeOff,
  'file-text': FileText,
  film: Film,
  filter: Filter,
  flame: Flame,
  footprints: Footprints,
  globe: Globe,
  grid: Grid,
  heart: Heart,
  'heart-pulse': HeartPulse,
  'help-circle': HelpCircle,
  home: Home,
  hotel: Hotel,
  image: ImageIcon,
  info: Info,
  'key-round': KeyRound,
  layers: Layers,
  'layout-grid': LayoutGrid,
  list: List,
  lock: Lock,
  'log-out': LogOut,
  mail: Mail,
  map: MapIcon,
  'map-pin': MapPin,
  menu: Menu,
  moon: Moon,
  'more-horizontal': MoreHorizontal,
  navigation: Navigation,
  package: Package,
  'paint-bucket': PaintBucket,
  palette: Palette,
  pencil: Pencil,
  phone: Phone,
  'pie-chart': PieChart,
  plane: Plane,
  'plane-landing': PlaneLanding,
  'plane-takeoff': PlaneTakeoff,
  plus: Plus,
  'plus-circle': PlusCircle,
  'circle-plus': PlusCircle,
  'qr-code': QrCode,
  receipt: Receipt,
  'refresh-cw': RefreshCw,
  search: Search,
  send: Send,
  settings: Settings,
  'share-2': Share2,
  'shield-check': ShieldCheck,
  ship: Ship,
  'shopping-bag': ShoppingBag,
  sliders: Sliders,
  smartphone: Smartphone,
  sparkles: Sparkles,
  star: Star,
  store: Store,
  sun: Sun,
  'table-2': Table2,
  tag: Tag,
  tags: Tags,
  ticket: Ticket,
  train: Train,
  'train-front': TrainFront,
  trash: Trash2,
  'trash-2': Trash2,
  'trending-down': TrendingDown,
  'trending-up': TrendingUp,
  truck: Truck,
  user: User,
  'user-check': UserCheck,
  'user-plus': UserPlus,
  users: Users,
  utensils: Utensils,
  wallet: Wallet,
  x: X,
  zap: Zap,
};

export interface AppIconProps {
  name: AppIconName;
  className?: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  'aria-hidden'?: boolean;
}

export function AppIcon({
  name,
  className = '',
  size = 20,
  color,
  strokeWidth = 2,
  'aria-hidden': ariaHidden = true,
}: AppIconProps) {
  const normalized = String(name || '').toLowerCase();
  const mappedName = LEGACY_NAME_MAP[normalized] || normalized;

  if (mappedName === 'google') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={className}
        aria-hidden={ariaHidden}
        style={color ? { color } : undefined}
      >
        <path
          d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
          fill="currentColor"
        />
      </svg>
    );
  }

  if (mappedName === 'apple') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden={ariaHidden}
        style={color ? { color } : undefined}
      >
        <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
      </svg>
    );
  }

  const IconComponent = ICON_MAP[mappedName] || HelpCircle;

  return (
    <IconComponent
      size={size}
      strokeWidth={strokeWidth}
      className={className}
      style={color ? { color } : undefined}
      aria-hidden={ariaHidden}
    />
  );
}

export default AppIcon;
