import { BackgroundPattern } from '@/components/background-patterns';

/**
 * A bounded decorative accent for compact workspace headings. The existing
 * BackgroundPattern decides visibility and style from the current appearance
 * preference; no forced decorations or animation.
 */
export function WorkspaceHeaderPattern({ side = 'right' }: { side?: 'left' | 'right' }) {
  return (
    <BackgroundPattern
      variant="header"
      density="balanced"
      placement="center"
      className={`workspace-header-pattern absolute inset-y-0 -z-10 w-full max-w-56 sm:max-w-[26rem] ${side === 'right' ? 'right-0 lg:right-[12%]' : 'left-0'}`}
    />
  );
}
