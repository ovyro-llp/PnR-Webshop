import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth/server-session';

export async function GET(req: NextRequest) {
  const session = await getAdminSession(req);
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, user: session });
}
