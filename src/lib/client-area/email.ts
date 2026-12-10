/**
 * Plantillas de correo corporativo "La Abuela" y servicio de envío trazado para Área de Clientes V3.
 * Cumple DM-01 (cero emojis), DM-13 (paleta corporativa) y hora oficial Europe/Madrid.
 */

import { sendDirectEmail, getGmailConfigStatus } from '@/lib/email/gmail-service';
import {
  ClientAreaCompany,
  ClientEmailEventType,
  ClientPublicationVersion,
  ExpiryPreset,
} from '@/types/client-area';
import { EXPIRY_PRESET_LABELS, formatFileSize, formatMadridDateTime } from '@/lib/client-area/time';

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getPublicClientPortalBaseUrl(originOverride?: string): string {
  if (process.env.NEXT_PUBLIC_CLIENT_PORTAL_URL?.trim()) {
    return process.env.NEXT_PUBLIC_CLIENT_PORTAL_URL.trim().replace(/\/+$/, '');
  }
  if (originOverride?.trim()) {
    return originOverride.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function getClientPortalUrl(pathSuffix = '/clientes', originOverride?: string): string {
  const base = getPublicClientPortalBaseUrl(originOverride);
  // Si el dominio ya apunta a clientes.brainupgrup.com, la raíz sirve el área de cliente
  if (/^https?:\/\/clientes\./i.test(base)) {
    const clean = pathSuffix.replace(/^\/clientes/, '') || '/';
    return `${base}${clean.startsWith('/') ? clean : `/${clean}`}`;
  }
  return `${base}${pathSuffix.startsWith('/') ? pathSuffix : `/${pathSuffix}`}`;
}

export interface PublicationPreviewItem {
  fileName: string;
  sizeBytes?: number;
  description: string;
  expiryPreset: ExpiryPreset;
  expiresAt: string | null;
  folderPath?: string;
}

/**
 * Genera el asunto, texto plano literal y HTML del aviso de publicación.
 * Se usa tanto en la vista previa del modal de la PM como en el envío real.
 */
export function buildPublicationEmail(params: {
  companyName: string;
  clientCode: string;
  recipientName?: string;
  pmName: string;
  items: PublicationPreviewItem[];
  portalUrl?: string;
}): { subject: string; text: string; html: string } {
  const count = params.items.length;
  const portalUrl = params.portalUrl || getClientPortalUrl('/clientes');
  const subject =
    count === 1
      ? `Nuevo archivo disponible en tu Área de Clientes: ${params.items[0].fileName}`
      : `${count} nuevos archivos disponibles en tu Área de Clientes (${params.companyName})`;

  const greetingName = params.recipientName?.trim() || params.companyName;

  const textLines = [
    `Hola ${greetingName},`,
    '',
    count === 1
      ? `${params.pmName} (Brain Up Grup) ha compartido un nuevo archivo para ${params.companyName} (${params.clientCode}):`
      : `${params.pmName} (Brain Up Grup) ha compartido ${count} nuevos archivos para ${params.companyName} (${params.clientCode}):`,
    '',
  ];

  params.items.forEach((item, idx) => {
    const expiryText = item.expiresAt
      ? `${EXPIRY_PRESET_LABELS[item.expiryPreset]} · Disponible hasta ${formatMadridDateTime(item.expiresAt)}`
      : 'Sin caducidad (Indefinido)';
    textLines.push(
      `${idx + 1}. ${item.fileName}${item.sizeBytes ? ` (${formatFileSize(item.sizeBytes)})` : ''}`,
      `   Carpeta: ${item.folderPath || 'Mis archivos'}`,
      `   Descripción: ${item.description}`,
      `   Disponibilidad: ${expiryText}`,
      ''
    );
  });

  textLines.push(
    `Accede a tu Área de Clientes para revisarlo y descargarlo: ${portalUrl}`,
    '',
    'Recibirás recordatorios automáticos cada 24 horas mientras existan archivos pendientes de descarga.',
    'Brain Up Grup · Área de Clientes IAIAHUB'
  );

  const itemsHtml = params.items
    .map((item) => {
      const expiryText = item.expiresAt
        ? formatMadridDateTime(item.expiresAt)
        : 'Sin caducidad (Indefinido)';
      return `
        <tr>
          <td style="padding: 14px 16px; border-bottom: 1px solid #E9E2F8;">
            <div style="font-size: 14px; font-weight: 800; color: #191654;">${escapeHtml(item.fileName)}</div>
            <div style="font-size: 12px; color: #6B7280; margin-top: 2px;">
              Carpeta: <strong>${escapeHtml(item.folderPath || 'Mis archivos')}</strong>${item.sizeBytes ? ` &middot; ${formatFileSize(item.sizeBytes)}` : ''}
            </div>
            <div style="margin-top: 8px; padding: 10px 12px; background-color: #F8F6FC; border-left: 3px solid #8E0E75; border-radius: 6px; font-size: 13px; color: #1F2937; line-height: 1.45;">
              ${escapeHtml(item.description)}
            </div>
            <div style="margin-top: 8px; font-size: 12px; color: #8E0E75; font-weight: 700;">
              Disponible hasta: ${escapeHtml(expiryText)}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const html = wrapClientAreaEmailHtml({
    eyebrow: `Área de Clientes · ${params.companyName} (${params.clientCode})`,
    title: count === 1 ? 'Tienes un archivo listo para descargar' : `Tienes ${count} archivos listos para descargar`,
    bodyHtml: `
      <p style="margin: 0 0 12px 0; font-size: 14px; color: #1F2937;">Hola <strong>${escapeHtml(greetingName)}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #374151; line-height: 1.55;">
        <strong>${escapeHtml(params.pmName)}</strong> ha publicado ${count === 1 ? 'un nuevo entregable' : `${count} nuevos entregables`} en tu Área de Clientes de Brain Up Grup:
      </p>
      <table width="100%" cellpadding="0" cellspacing="0" style="border: 1px solid #D8CFF0; border-radius: 10px; overflow: hidden; background-color: #FFFFFF;">
        ${itemsHtml}
      </table>
      <div style="margin-top: 22px; text-align: center;">
        <a href="${escapeHtml(portalUrl)}" style="display: inline-block; padding: 12px 24px; background-color: #8E0E75; color: #FFFFFF; text-decoration: none; font-weight: 800; font-size: 14px; border-radius: 10px;">
          Abrir Área de Clientes
        </a>
      </div>
      <p style="margin: 18px 0 0 0; font-size: 12px; color: #6B7280; line-height: 1.5;">
        Mientras no se complete la descarga del archivo, te enviaremos un recordatorio agrupado cada 24 horas para evitar que caduque.
      </p>
    `,
  });

  return { subject, text: textLines.join('\n'), html };
}

/**
 * Recordatorio agrupado cada 24h por cliente ordenado por vencimiento más próximo.
 */
export function buildReminder24hEmail(params: {
  company: ClientAreaCompany;
  recipientName?: string;
  versions: ClientPublicationVersion[];
  portalUrl?: string;
}): { subject: string; text: string; html: string } {
  const portalUrl = params.portalUrl || getClientPortalUrl('/clientes');
  const sorted = [...params.versions].sort((a, b) => {
    const ta = a.expires_at ? Date.parse(a.expires_at) : Number.MAX_SAFE_INTEGER;
    const tb = b.expires_at ? Date.parse(b.expires_at) : Number.MAX_SAFE_INTEGER;
    return ta - tb;
  });

  const count = sorted.length;
  const subject = `Recordatorio: ${count} archivo${count === 1 ? '' : 's'} pendiente${count === 1 ? '' : 's'} de descarga (${params.company.name})`;

  const textLines = [
    `Hola ${params.recipientName || params.company.name},`,
    '',
    `Tienes ${count} archivo${count === 1 ? '' : 's'} pendiente${count === 1 ? '' : 's'} de descargar en tu Área de Clientes (ordenados por vencimiento más próximo):`,
    '',
  ];

  sorted.forEach((v, idx) => {
    textLines.push(
      `${idx + 1}. ${v.file_name}`,
      `   Descripción: ${v.description}`,
      `   Caduca: ${v.expires_at ? formatMadridDateTime(v.expires_at) : 'Sin caducidad (Indefinido)'}`,
      ''
    );
  });

  textLines.push(`Accede y descarga aquí: ${portalUrl}`);

  const rowsHtml = sorted
    .map((v) => {
      const exp = v.expires_at ? formatMadridDateTime(v.expires_at) : 'Sin caducidad';
      return `
        <tr>
          <td style="padding: 12px 14px; border-bottom: 1px solid #E9E2F8;">
            <div style="font-size: 13px; font-weight: 800; color: #191654;">${escapeHtml(v.file_name)}</div>
            <div style="font-size: 12px; color: #4B5563; margin-top: 3px;">${escapeHtml(v.description)}</div>
            <div style="font-size: 11px; color: #DC2626; font-weight: 700; margin-top: 4px;">Caduca: ${escapeHtml(exp)}</div>
          </td>
        </tr>
      `;
    })
    .join('');

  const html = wrapClientAreaEmailHtml({
    eyebrow: `Recordatorio 24 h · ${params.company.name} (${params.company.client_code})`,
    title: `Tienes ${count} archivo${count === 1 ? '' : 's'} pendiente${count === 1 ? '' : 's'} de descarga`,
    bodyHtml: `
      <p style="margin: 0 0 14px 0; font-size: 14px; color: #374151; line-height: 1.55;">
        Te recordamos que los siguientes archivos continúan pendientes de descarga (ordenados por caducidad más próxima):
      </p>
      <table width="100%" cellpadding="0" cellspacing="0" style="border: 1px solid #D8CFF0; border-radius: 10px; overflow: hidden;">
        ${rowsHtml}
      </table>
      <div style="margin-top: 20px; text-align: center;">
        <a href="${escapeHtml(portalUrl)}" style="display: inline-block; padding: 12px 24px; background-color: #8E0E75; color: #FFFFFF; text-decoration: none; font-weight: 800; font-size: 14px; border-radius: 10px;">
          Descargar archivos pendientes
        </a>
      </div>
    `,
  });

  return { subject, text: textLines.join('\n'), html };
}

export function buildClientInviteEmail(params: {
  companyName: string;
  clientCode: string;
  recipientName: string;
  inviteUrl: string;
  expiresAtIso: string;
}): { subject: string; text: string; html: string } {
  const subject = `Invitación a tu Área de Clientes de Brain Up Grup (${params.companyName})`;
  const expText = formatMadridDateTime(params.expiresAtIso);
  const text = [
    `Hola ${params.recipientName},`,
    '',
    `Brain Up Grup ha activado tu acceso al Área de Clientes de ${params.companyName} (${params.clientCode}).`,
    `Configura tu contraseña desde este enlace privado (válido hasta ${expText}):`,
    params.inviteUrl,
    '',
    'Desde el portal podrás descargar los archivos compartidos por tu Project Manager y enviarnos material de forma segura.',
  ].join('\n');

  const html = wrapClientAreaEmailHtml({
    eyebrow: `Activación de Cuenta · ${params.companyName} (${params.clientCode})`,
    title: 'Activa tu acceso al Área de Clientes',
    bodyHtml: `
      <p style="margin: 0 0 12px 0; font-size: 14px; color: #1F2937;">Hola <strong>${escapeHtml(params.recipientName)}</strong>,</p>
      <p style="margin: 0 0 18px 0; font-size: 14px; color: #374151; line-height: 1.55;">
        Hemos creado tu cuenta de interlocutor para <strong>${escapeHtml(params.companyName)}</strong>. Pulsa el botón para definir tu contraseña y acceder a tus carpetas privadas.
      </p>
      <div style="text-align: center; margin: 22px 0;">
        <a href="${escapeHtml(params.inviteUrl)}" style="display: inline-block; padding: 12px 26px; background-color: #8E0E75; color: #FFFFFF; text-decoration: none; font-weight: 800; font-size: 14px; border-radius: 10px;">
          Configurar contraseña y entrar
        </a>
      </div>
      <p style="margin: 0; font-size: 12px; color: #6B7280;">Enlace válido hasta ${escapeHtml(expText)}.</p>
    `,
  });

  return { subject, text, html };
}

export function buildDirectCredentialsEmail(params: {
  companyName: string;
  clientCode: string;
  recipientName: string;
  email: string;
  password: string;
  portalLoginUrl: string;
}): { subject: string; text: string; redactedText: string; html: string } {
  const subject = `Tus credenciales de acceso al Área de Clientes de Brain Up Grup (${params.companyName})`;
  const text = [
    `Hola ${params.recipientName},`,
    '',
    `Brain Up Grup ha activado tu acceso al Área de Clientes de ${params.companyName} (${params.clientCode}).`,
    '',
    `Acceso: ${params.portalLoginUrl}`,
    `Correo: ${params.email}`,
    `Contraseña: ${params.password}`,
    '',
    'Guarda estas credenciales en un lugar seguro. Desde el portal podrás descargar tus entregables y enviarnos material directamente.',
  ].join('\n');

  const redactedText = text.replace(`Contraseña: ${params.password}`, 'Contraseña: [ocultada por seguridad]');

  const html = wrapClientAreaEmailHtml({
    eyebrow: `Credenciales de Acceso · ${params.companyName} (${params.clientCode})`,
    title: 'Tu acceso al Área de Clientes está listo',
    bodyHtml: `
      <p style="margin: 0 0 12px 0; font-size: 14px; color: #1F2937;">Hola <strong>${escapeHtml(params.recipientName)}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #374151; line-height: 1.55;">
        Hemos habilitado tu acceso privado al Área de Clientes de <strong>${escapeHtml(params.companyName)}</strong> con estas credenciales:
      </p>
      <div style="padding: 14px 16px; background-color: #F8F6FC; border: 1px solid #D8CFF0; border-radius: 10px; font-size: 13px; color: #191654; line-height: 1.7;">
        <div><strong>Correo:</strong> ${escapeHtml(params.email)}</div>
        <div><strong>Contraseña:</strong> <code style="background:#FFFFFF;padding:2px 8px;border-radius:6px;border:1px solid #D8CFF0;font-weight:800;color:#8E0E75;">${escapeHtml(params.password)}</code></div>
      </div>
      <div style="text-align: center; margin: 22px 0;">
        <a href="${escapeHtml(params.portalLoginUrl)}" style="display: inline-block; padding: 12px 26px; background-color: #8E0E75; color: #FFFFFF; text-decoration: none; font-weight: 800; font-size: 14px; border-radius: 10px;">
          Entrar al Área de Clientes
        </a>
      </div>
    `,
  });

  return { subject, text, redactedText, html };
}

export function buildPasswordResetEmail(params: {
  companyName: string;
  recipientName: string;
  resetUrl: string;
  expiresAtIso: string;
}): { subject: string; text: string; html: string } {
  const subject = `Restablecimiento de contraseña · Área de Clientes Brain Up Grup`;
  const expText = formatMadridDateTime(params.expiresAtIso);
  const text = [
    `Hola ${params.recipientName},`,
    '',
    `Hemos recibido una solicitud para restablecer la contraseña de tu Área de Clientes (${params.companyName}).`,
    `Usa este enlace seguro antes del ${expText}:`,
    params.resetUrl,
    '',
    'Si no has solicitado este cambio, puedes ignorar este mensaje.',
  ].join('\n');

  const html = wrapClientAreaEmailHtml({
    eyebrow: `Seguridad de Acceso · ${params.companyName}`,
    title: 'Restablecer contraseña',
    bodyHtml: `
      <p style="margin: 0 0 12px 0; font-size: 14px; color: #1F2937;">Hola <strong>${escapeHtml(params.recipientName)}</strong>,</p>
      <p style="margin: 0 0 18px 0; font-size: 14px; color: #374151; line-height: 1.55;">
        Pulsa el botón para establecer una nueva contraseña en tu Área de Clientes. Este enlace caduca el <strong>${escapeHtml(expText)}</strong>.
      </p>
      <div style="text-align: center; margin: 22px 0;">
        <a href="${escapeHtml(params.resetUrl)}" style="display: inline-block; padding: 12px 26px; background-color: #191654; color: #FFFFFF; text-decoration: none; font-weight: 800; font-size: 14px; border-radius: 10px;">
          Elegir nueva contraseña
        </a>
      </div>
      <p style="margin: 0; font-size: 12px; color: #6B7280;">Si no solicitaste el restablecimiento, ignora este correo.</p>
    `,
  });

  return { subject, text, html };
}

export function buildPmActivityEmail(params: {
  companyName: string;
  clientCode: string;
  kind: 'download_started' | 'download_completed' | 'client_upload';
  actorName: string;
  fileName: string;
  folderPath?: string;
  whenIso: string;
}): { subject: string; text: string; html: string } {
  const whenStr = formatMadridDateTime(params.whenIso);
  const titles = {
    download_started: `Descarga iniciada por el cliente: ${params.fileName}`,
    download_completed: `Descarga completada y confirmada: ${params.fileName}`,
    client_upload: `Nuevo material subido por el cliente: ${params.fileName}`,
  };
  const descriptions = {
    download_started: `${params.actorName} ha iniciado la descarga de "${params.fileName}" para ${params.companyName} (${params.clientCode}).`,
    download_completed: `${params.actorName} ha completado la descarga de "${params.fileName}" para ${params.companyName} (${params.clientCode}). Se ha retirado la etiqueta "Pendiente de descarga" y se detienen los recordatorios.`,
    client_upload: `${params.actorName} ha subido "${params.fileName}" a "${params.folderPath || 'Material del cliente'}" en ${params.companyName} (${params.clientCode}).`,
  };
  const subject = `[${params.clientCode} ${params.companyName}] ${titles[params.kind]}`;
  const text = `${descriptions[params.kind]}\nFecha y hora: ${whenStr}`;
  const html = wrapClientAreaEmailHtml({
    eyebrow: `Aviso Interno Project Manager · ${params.companyName} (${params.clientCode})`,
    title: titles[params.kind],
    bodyHtml: `
      <p style="margin: 0 0 12px 0; font-size: 14px; color: #1F2937; line-height: 1.55;">${escapeHtml(descriptions[params.kind])}</p>
      <div style="padding: 12px 14px; background-color: #F8F6FC; border: 1px solid #D8CFF0; border-radius: 8px; font-size: 12px; color: #4B5563;">
        <div><strong>Interlocutor:</strong> ${escapeHtml(params.actorName)}</div>
        <div style="margin-top: 4px;"><strong>Archivo:</strong> ${escapeHtml(params.fileName)}</div>
        ${params.folderPath ? `<div style="margin-top: 4px;"><strong>Carpeta:</strong> ${escapeHtml(params.folderPath)}</div>` : ''}
        <div style="margin-top: 4px;"><strong>Fecha (Europe/Madrid):</strong> ${escapeHtml(whenStr)}</div>
      </div>
    `,
  });

  return { subject, text, html };
}

function wrapClientAreaEmailHtml(params: { eyebrow: string; title: string; bodyHtml: string }): string {
  return `
<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><title>${escapeHtml(params.title)}</title></head>
<body style="margin:0;padding:0;background-color:#F8F6FC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#F8F6FC;padding:24px 12px;">
    <tr>
      <td align="center">
        <table width="620" cellpadding="0" cellspacing="0" style="max-width:620px;width:100%;background-color:#FFFFFF;border-radius:16px;border:1px solid #D8CFF0;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#191654 0%,#8E0E75 100%);padding:22px 26px;color:#FFFFFF;">
              <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#E9D5FF;margin-bottom:4px;">
                ${escapeHtml(params.eyebrow)}
              </div>
              <h1 style="margin:0;font-size:19px;font-weight:900;color:#FFFFFF;">${escapeHtml(params.title)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px;">${params.bodyHtml}</td>
          </tr>
          <tr>
            <td style="padding:16px 26px;background-color:#F8F6FC;border-top:1px solid #D8CFF0;text-align:center;font-size:11px;color:#6B7280;">
              Brain Up Grup &middot; Área de Clientes IAIAHUB &middot; Comunicación automática confidencial
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

/**
 * Envía el correo vía transporte corporativo (Nodemailer/Gmail) o simulación en dev
 * y devuelve el resultado listo para persistir en client_email_logs.
 */
export async function dispatchClientAreaEmail(params: {
  to: string;
  eventType: ClientEmailEventType;
  subject: string;
  html: string;
  text: string;
}): Promise<{
  status: 'sent' | 'failed';
  providerMessageId: string | null;
  errorMessage: string | null;
  simulated: boolean;
  quotaExceeded?: boolean;
}> {
  const res = await sendDirectEmail({
    to: params.to,
    subject: params.subject,
    html: params.html,
    text: params.text,
  });

  if (res.success) {
    return {
      status: 'sent',
      providerMessageId: res.messageId || (res.simulated ? `sim_${Date.now()}` : null),
      errorMessage: null,
      simulated: Boolean(res.simulated),
    };
  }
  return {
    status: 'failed',
    providerMessageId: null,
    errorMessage: res.error || 'Error desconocido al enviar el correo.',
    simulated: false,
    quotaExceeded: Boolean(res.quotaExceeded),
  };
}

export function isClientAreaEmailConfigured(): boolean {
  return getGmailConfigStatus().isConfigured;
}
