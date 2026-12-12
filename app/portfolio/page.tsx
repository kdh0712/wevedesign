import type { Metadata } from 'next';
import WeveDesignLanding from '@/app/lib/weve-design-landing';

export const metadata: Metadata = {
  title: '인테리어 시공 사례',
  description: '위브디자인이 직접 시공한 주거 및 상업 공간 인테리어 리모델링 시공 사례(포트폴리오)입니다.',
  alternates: { canonical: '/portfolio' },
};

export default function PortfolioPage() {
  return <WeveDesignLanding initialViewMode="portfolio" />;
}
