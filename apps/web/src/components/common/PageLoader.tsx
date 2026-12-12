import { BrandMark } from '@/components/common/BrandLogo';

export function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ivory-canvas" role="status" aria-label="جارٍ التحميل">
      <BrandMark className="h-8 animate-pulse text-imperial-burgundy" />
    </div>
  );
}
