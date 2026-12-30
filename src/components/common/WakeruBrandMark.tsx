import Image from 'next/image';
/** The founder-supplied transparent artwork, optimized for compact branding. */
export function WakeruBrandMark({ size = 32 }: { size?: number }) {
  return <Image src="/brand/wakeru-mark-v1.webp" alt="" width={size} height={size}
    data-wakeru-brand-mark="true" className="shrink-0 object-contain" unoptimized />;
}
