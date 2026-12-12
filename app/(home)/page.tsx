import WeveDesignLanding from '@/app/lib/weve-design-landing';

// The home page (/). The landing itself is a client component in app/lib/weve-design-landing.tsx, shared with the section
// pages and /portfolio; each route renders it from a server page like this one. The route group only keeps this file
// out of app/page.tsx, where the landing used to live.
export default function HomePage() {
  return <WeveDesignLanding />;
}
