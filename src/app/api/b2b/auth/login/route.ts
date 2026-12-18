import { NextRequest, NextResponse } from 'next/server';
import { b2bRepository } from '@/lib/b2b/b2b-repository';
import { B2B_SESSION_COOKIE, signSessionToken, checkRateLimit } from '@/lib/auth/server-session';

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'b2b-login', 10, 60_000);
  if (limited) return limited;
  try {
    const body = await req.json();
    const { clientSlug, username, password } = body;

    if (!clientSlug || !username || !password) {
      return NextResponse.json(
        { error: 'Client slug, username, and password are required.' },
        { status: 400 }
      );
    }

    const authResult = await b2bRepository.verifyClientLogin(clientSlug, username, password);

    if (!authResult) {
      return NextResponse.json(
        { error: 'Invalid client username or password for this organization.' },
        { status: 401 }
      );
    }

    const sessionPayload = {
      userId: authResult.user.id,
      name: authResult.user.name,
      username: authResult.user.username,
      clientId: authResult.client.id,
      clientSlug: authResult.client.slug,
      clientName: authResult.client.name,
      departmentId: authResult.department.id,
      departmentName: authResult.department.name,
      departmentCode: authResult.department.code,
    };

    const response = NextResponse.json({
      success: true,
      user: authResult.user,
      client: authResult.client,
      department: authResult.department,
    });

    // Set signed HTTP-only cookie for client portal
    const signedToken = signSessionToken({
      ...sessionPayload,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    response.cookies.set(B2B_SESSION_COOKIE, signedToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return response;
  } catch (err: any) {
    console.error('[API /api/b2b/auth/login Error]:', err);
    return NextResponse.json({ error: err.message || 'Login failed.' }, { status: 500 });
  }
}
