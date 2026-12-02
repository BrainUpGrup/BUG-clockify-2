'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';

function ClientLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token') || '';
  const modeParam = searchParams.get('mode') === 'reset' ? 'reset' : searchParams.get('mode') === 'invite' ? 'invite' : '';

  const [view, setView] = useState<'login' | 'forgot' | 'set_password'>(
    tokenParam && (modeParam === 'invite' || modeParam === 'reset') ? 'set_password' : 'login'
  );

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  // Invite / Reset state
  const [inviteInfo, setInviteInfo] = useState<{
    email: string;
    fullName: string;
    companyName: string;
    clientCode: string;
  } | null>(null);
  const [checkingToken, setCheckingToken] = useState<boolean>(Boolean(tokenParam));
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Comprobar si ya hay sesión activa
  useEffect(() => {
    if (tokenParam) return;
    fetch('/api/client-area/auth/session', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.authenticated) router.replace('/clientes');
      })
      .catch(() => {});
  }, [router, tokenParam]);

  // Validar token de invitación o restablecimiento
  useEffect(() => {
    if (!tokenParam || (modeParam !== 'invite' && modeParam !== 'reset')) return;
    setCheckingToken(true);
    setErrorMsg(null);
    fetch(`/api/client-area/auth/invite?token=${encodeURIComponent(tokenParam)}&mode=${modeParam}`, {
      cache: 'no-store',
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok || !d.ok) {
          setErrorMsg(d.error || 'El enlace no es válido o ha caducado.');
        } else {
          setInviteInfo({
            email: d.email,
            fullName: d.fullName,
            companyName: d.companyName,
            clientCode: d.clientCode,
          });
        }
      })
      .catch(() => setErrorMsg('No se pudo validar el enlace en este momento.'))
      .finally(() => setCheckingToken(false));
  }, [tokenParam, modeParam]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/client-area/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'No se pudo iniciar sesión.');
        return;
      }
      router.replace('/clientes');
    } catch {
      setErrorMsg('No se pudo conectar con el servidor. Inténtalo de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setDevResetUrl(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/client-area/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      setInfoMsg(
        data.message ||
          'Si existe una cuenta activa asociada a ese correo, recibirás instrucciones para restablecer tu contraseña.'
      );
      if (data.devResetUrl) {
        setDevResetUrl(data.devResetUrl);
      }
    } catch {
      setErrorMsg('Error enviando la solicitud.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg('Las dos contraseñas no coinciden.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/client-area/auth/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: tokenParam,
          mode: modeParam || 'invite',
          password: newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'No se pudo guardar tu contraseña.');
        return;
      }
      router.replace('/clientes');
    } catch {
      setErrorMsg('Error de conexión al activar tu cuenta.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F6FC] flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#D8CFF0] shadow-lg overflow-hidden">
        {/* Cabecera corporativa "La Abuela" */}
        <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-7 py-6 text-white">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-11 h-11 rounded-2xl bg-white p-1.5 flex items-center justify-center shadow-sm shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/isotipo.svg" alt="Brain Up Grup" className="w-full h-full object-contain" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-purple-200">
                Brain Up Grup
              </p>
              <h1 className="text-xl font-extrabold leading-tight">Área de Clientes</h1>
            </div>
          </div>
          <p className="text-xs text-purple-100 leading-relaxed">
            Espacio privado y seguro para descargar tus entregables y enviarnos material de tus proyectos.
          </p>
        </div>

        <div className="p-7 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2.5"
            >
              <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
              {devResetUrl && (
                <a
                  href={devResetUrl}
                  className="inline-block text-xs font-bold underline text-[#8E0E75] break-all"
                >
                  Abrir enlace de prueba (entorno desarrollo)
                </a>
              )}
            </div>
          )}

          {/* VISTA 1: LOGIN POR INVITACIÓN + CONTRASEÑA */}
          {view === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="client-email" className="block text-sm font-bold text-[#191654] mb-1.5">
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="client-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nombre@tuempresa.com"
                    className="w-full pl-10 pr-4 py-3 text-sm rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75] focus:border-[#8E0E75]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="client-password" className="block text-sm font-bold text-[#191654]">
                    Contraseña
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setView('forgot');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-xs font-bold text-[#8E0E75] hover:underline focus:outline-none focus:ring-2 focus:ring-[#8E0E75] rounded"
                  >
                    ¿Has olvidado tu contraseña?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="client-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Tu contraseña"
                    className="w-full pl-10 pr-11 py-3 text-sm rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75] focus:border-[#8E0E75]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#191654]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-5 rounded-xl text-sm font-extrabold bg-[#8E0E75] hover:bg-[#700B5C] text-white transition-colors shadow-sm disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#8E0E75]"
              >
                {submitting ? 'Entrando...' : 'Entrar al Área de Clientes'}
              </button>
            </form>
          )}

          {/* VISTA 2: RECUPERAR CONTRASEÑA (SIN REVELAR CUENTAS AJENAS) */}
          {view === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setView('login');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#191654] hover:text-[#8E0E75]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Volver al acceso
              </button>

              <div>
                <h2 className="text-base font-extrabold text-[#191654]">Recuperar contraseña</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Introduce el correo con el que accedes a tu Área de Clientes y te enviaremos un enlace seguro.
                </p>
              </div>

              <div>
                <label htmlFor="reset-email" className="block text-sm font-bold text-[#191654] mb-1.5">
                  Correo electrónico
                </label>
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nombre@tuempresa.com"
                  className="w-full px-4 py-3 text-sm rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-5 rounded-xl text-sm font-extrabold bg-[#191654] hover:bg-[#26217A] text-white transition-colors disabled:opacity-50"
              >
                {submitting ? 'Enviando...' : 'Enviar enlace de recuperación'}
              </button>
            </form>
          )}

          {/* VISTA 3: ACTIVACIÓN DE INVITACIÓN O NUEVA CONTRASEÑA */}
          {view === 'set_password' && (
            <div className="space-y-4">
              {checkingToken ? (
                <p className="text-sm text-center text-slate-500 py-6">Verificando enlace seguro...</p>
              ) : inviteInfo ? (
                <form onSubmit={handleSetPassword} className="space-y-4">
                  <div className="p-3.5 rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0]">
                    <p className="text-xs font-bold text-[#8E0E75]">
                      {inviteInfo.clientCode ? `${inviteInfo.clientCode} · ` : ''}
                      {inviteInfo.companyName}
                    </p>
                    <p className="text-sm font-extrabold text-[#191654] mt-0.5">{inviteInfo.fullName}</p>
                    <p className="text-xs text-slate-600">{inviteInfo.email}</p>
                  </div>

                  <div>
                    <label htmlFor="new-pwd" className="block text-sm font-bold text-[#191654] mb-1.5">
                      Crea tu contraseña
                    </label>
                    <div className="relative">
                      <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="new-pwd"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo 8 caracteres (letras y números)"
                        className="w-full pl-10 pr-11 py-3 text-sm rounded-xl border border-[#D8CFF0] text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="confirm-pwd" className="block text-sm font-bold text-[#191654] mb-1.5">
                      Repite tu contraseña
                    </label>
                    <input
                      id="confirm-pwd"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirma tu contraseña"
                      className="w-full px-4 py-3 text-sm rounded-xl border border-[#D8CFF0] text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3.5 px-5 rounded-xl text-sm font-extrabold bg-[#8E0E75] hover:bg-[#700B5C] text-white transition-colors disabled:opacity-50"
                  >
                    {submitting
                      ? 'Guardando...'
                      : modeParam === 'reset'
                      ? 'Guardar nueva contraseña y entrar'
                      : 'Activar cuenta y entrar'}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setView('login')}
                  className="w-full py-3 px-4 rounded-xl text-sm font-bold bg-[#F8F6FC] border border-[#D8CFF0] text-[#191654] hover:bg-[#EAE4F7]"
                >
                  Ir al inicio de sesión
                </button>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-[#EAE4F7] flex items-center justify-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-[#8E0E75]" />
            <span>Acceso privado exclusivo por invitación de Brain Up Grup</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ClientAreaLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F6FC] flex items-center justify-center text-sm font-bold text-[#191654]">
          Cargando acceso al Área de Clientes...
        </div>
      }
    >
      <ClientLoginInner />
    </Suspense>
  );
}
