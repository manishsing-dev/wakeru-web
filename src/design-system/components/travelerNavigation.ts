import type { NavItem, NavSection } from './AppSidebar';

const home: NavItem = { id: 'dashboard', label: 'Home', icon: 'grid', route: '/dashboard' };

const sections: NavSection[] = [
  {
    id: 'trips',
    title: 'Trips',
    count: 5,
    defaultOpen: true,
    items: [
      { id: 'trips', label: 'My Trips', icon: 'plane', route: '/trips', match: ['/trips'] },
      { id: 'bookings', label: 'My Bookings', icon: 'calendar', route: '/bookings' },
      { id: 'reminders', label: 'Reminders', icon: 'bell', route: '/reminders' },
      { id: 'friends', label: 'Friends', icon: 'users', route: '/friends' },
      {
        id: 'invites',
        label: 'Invitations & Requests',
        icon: 'mail',
        route: '/invitations',
        match: ['/invitations', '/requests'],
      },
    ],
  },
  {
    id: 'finance',
    title: 'Finance',
    count: 6,
    defaultOpen: true,
    items: [
      { id: 'expenses', label: 'Expenses', icon: 'receipt', route: '/expenses' },
      { id: 'finance', label: 'Regular Expenses', icon: 'wallet', route: '/finance' },
      { id: 'transactions', label: 'Transactions', icon: 'banknote', route: '/finance/transactions' },
      { id: 'balances', label: 'Settlements', icon: 'check-circle', route: '/settlements' },
      { id: 'analytics', label: 'Analytics', icon: 'bar-chart-2', route: '/analytics' },
      { id: 'insights', label: 'Insights', icon: 'sparkles', route: '/insights', tag: 'pro' },
    ],
  },
  {
    id: 'discover',
    title: 'Discover',
    count: 2,
    defaultOpen: true,
    items: [
      { id: 'explore', label: 'Explore Local', icon: 'compass', route: '/discover' },
      { id: 'community', label: 'Community Plans', icon: 'layers', route: '/community' },
    ],
  },
  {
    id: 'profile',
    title: 'Profile',
    count: 5,
    defaultOpen: false,
    items: [
      { id: 'achievements', label: 'Achievements', icon: 'award', route: '/achievements' },
      { id: 'appearance', label: 'Appearance', icon: 'palette', route: '/appearance' },
      { id: 'plans', label: 'Plans & Billing', icon: 'tag', route: '/plans' },
      { id: 'mcp-access', label: 'AI & MCP Access', icon: 'sparkles', route: '/settings/integrations/mcp' },
      { id: 'privacy', label: 'Privacy & Security', icon: 'lock', route: '/privacy' },
    ],
  },
];

const marketplaceItems = new Set(['explore', 'community', 'bookings', 'reminders']);
const shortcuts = new Set(['trips', 'expenses', 'finance']);

export function travelerNavigation(marketplaceEnabled: boolean, collapsed: boolean) {
  const primary: NavItem[] = [home, {id:'search',label:'Search travel',icon:'search',route:'/search'}];
  const visible = sections.flatMap(section => {
    const items = section.items.filter(item => {
      if (!marketplaceEnabled && marketplaceItems.has(item.id)) return false;
      if (collapsed && shortcuts.has(item.id)) {
        primary.push(item);
        return false;
      }
      return true;
    });
    return items.length ? [{ ...section, items, count: items.length }] : [];
  });
  return { primary, visible };
}
