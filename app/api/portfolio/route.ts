import { NextResponse } from 'next/server';
import { getLiveSites } from '@/app/api/live-sites/_data';
import { getPortfolioData } from '@/app/lib/portfolio-data';

export const revalidate = 60;

export async function GET() {
  try {
    // liveSites never fails the answer: it is [] when the office records cannot be read.
    const [data, liveSites] = await Promise.all([getPortfolioData(), getLiveSites()]);

    return NextResponse.json({ ...data, liveSites }, {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Failed to load Sanity portfolio data.', error);
    return NextResponse.json(
      {
        error: '프로젝트 데이터를 불러오지 못했습니다.',
        projects: [],
        categories: [],
        settings: null,
      },
      { status: 500 },
    );
  }
}
