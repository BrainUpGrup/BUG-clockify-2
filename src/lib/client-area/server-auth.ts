/**
 * Verificación de sesión de cliente en servidor con revocación inmediata vía session_version.
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  CLIENT_AREA_COOKIE_NAME,
  verifyClientAreaSessionToken,
} from '@/lib/client-area/auth';
import {
  getClientAccountById,
  getClientAreaCompany,
} from '@/lib/client-area/store';
import { ClientAccount, ClientAreaCompany } from '@/types/client-area';

export interface VerifiedClientRequest {
  account: ClientAccount | null;
  company: ClientAreaCompany | null;
  errorResponse: NextResponse | null;
}

export async function requireClientAreaSession(req: NextRequest): Promise<VerifiedClientRequest> {
  const token = req.cookies.get(CLIENT_AREA_COOKIE_NAME)?.value;
  const payload = await verifyClientAreaSessionToken(token);
  if (!payload) {
    return {
      account: null,
      company: null,
      errorResponse: NextResponse.json(
        { error: 'Sesión no válida o caducada. Inicia sesión en tu Área de Clientes.' },
        { status: 401 }
      ),
    };
  }

  const account = await getClientAccountById(payload.accountId);
  if (!account || account.status !== 'active' || account.session_version !== payload.sessionVersion) {
    const res = NextResponse.json(
      { error: 'Tu acceso ha sido actualizado o revocado. Contacta con Brain Up Grup.' },
      { status: 401 }
    );
    res.cookies.set({
      name: CLIENT_AREA_COOKIE_NAME,
      value: '',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    return { account: null, company: null, errorResponse: res };
  }

  const company = await getClientAreaCompany(account.company_id);
  if (!company || !company.is_active) {
    return {
      account: null,
      company: null,
      errorResponse: NextResponse.json(
        { error: 'La cuenta de empresa no se encuentra activa.' },
        { status: 403 }
      ),
    };
  }

  return { account, company, errorResponse: null };
}

export function attachClientAreaCookie(res: NextResponse, signedToken: string) {
  res.cookies.set({
    name: CLIENT_AREA_COOKIE_NAME,
    value: signedToken,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearClientAreaCookie(res: NextResponse) {
  res.cookies.set({
    name: CLIENT_AREA_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}
