import WeveDesignLanding from '@/app/lib/weve-design-landing';
import { getInitialPortfolio } from '@/app/lib/portfolio-data';

// Rebuilt at most once a minute, like the Sanity reads in portfolio-data.ts.
export const revalidate = 60;

// The home page (/). The landing itself is a client component in app/lib/weve-design-landing.tsx, shared with the section
// pages and /portfolio; each route renders it from a server page like this one, which loads the projects so the first
// HTML already has the cards. The route group only keeps this file out of app/page.tsx, where the landing used to live.
export default async function HomePage() {
  return <WeveDesignLanding initialPortfolio={await getInitialPortfolio()} />;
}
