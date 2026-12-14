import { NextRequest, NextResponse } from 'next/server';
import { slackApi, getBotInstallation } from '@/lib/slack/client';
import { requireHubAppAccess } from '@/lib/server-hub-permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_SLACK_HOSTS = new Set([
  'files.slack.com',
  'files-pri.slack.com',
  'files-origin.slack.com',
]);

function isAllowedSlackFileUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      ALLOWED_SLACK_HOSTS.has(host) ||
      host.endsWith('.slack.com') ||
      host.endsWith('.slack-edge.com')
    );
  } catch {
    return false;
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireHubAppAccess(req, 'chat');
  if (errorResponse) return errorResponse;

  try {
    const { id: rawFileId } = await context.params;
    const safeFileId = (rawFileId || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'archivo';
    const url = req.nextUrl.searchParams.get('url');
    const isDownload = req.nextUrl.searchParams.get('download') === '1';

    if (url && !url.startsWith('data:') && !isAllowedSlackFileUrl(url)) {
      return NextResponse.json(
        { error: 'URL de archivo externa no permitida.' },
        { status: 400 }
      );
    }

    let slackToken = process.env.SLACK_BOT_TOKEN;
    if (!slackToken) {
      try {
        const install = await getBotInstallation();
        slackToken = install?.token;
      } catch {
        slackToken = undefined;
      }
    }

    let downloadUrl: string | null | undefined = url;

    // Si no vino la URL directa por parámetro, consultar a la API de Slack info del archivo
    if (!downloadUrl && slackToken && rawFileId) {
      try {
        const fileInfo = await slackApi<{
          ok: boolean;
          file?: {
            name: string;
            url_private_download?: string;
            url_private?: string;
            mimetype?: string;
          };
        }>('files.info', { file: rawFileId }, slackToken);

        if (fileInfo.ok && fileInfo.file) {
          downloadUrl = fileInfo.file.url_private_download || fileInfo.file.url_private;
        }
      } catch (err) {
        console.warn('Error obteniendo info de archivo en Slack:', err);
      }
    }

    if (!downloadUrl) {
      return NextResponse.json(
        { error: 'Archivo no encontrado o no se ha especificado la URL de descarga' },
        { status: 404 }
      );
    }

    // Si la URL es una data URL en base64 (modo local/simulado)
    if (downloadUrl.startsWith('data:')) {
      const [header, base64Data] = downloadUrl.split(',');
      const mime = header.match(/:(.*?);/)?.[1] || 'application/octet-stream';
      const buffer = Buffer.from(base64Data, 'base64');
      const isSvg = mime.toLowerCase().includes('svg');
      const headers: Record<string, string> = {
        'Content-Type': mime,
        'Content-Length': String(buffer.byteLength),
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition':
          isDownload || isSvg
            ? `attachment; filename="adjunto_${safeFileId}"`
            : 'inline',
        'Cache-Control': 'private, max-age=3600',
      };
      if (isSvg) {
        headers['Content-Security-Policy'] = "sandbox; default-src 'none'";
      }

      return new NextResponse(buffer, { headers });
    }

    if (!isAllowedSlackFileUrl(downloadUrl)) {
      return NextResponse.json({ error: 'Origen de descarga no autorizado.' }, { status: 400 });
    }

    // Petición autenticada a Slack con el Bearer Token
    const res = await fetch(downloadUrl, {
      headers: slackToken ? { Authorization: `Bearer ${slackToken}` } : {},
      cache: 'no-store',
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Error de Slack al recuperar el archivo: ${res.statusText}` },
        { status: res.status }
      );
    }

    const contentType = res.headers.get('content-type') || 'application/octet-stream';
    const contentLength = res.headers.get('content-length');
    const body = res.body;
    const isSvg = contentType.toLowerCase().includes('svg');

    const responseHeaders: Record<string, string> = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
    };

    if (contentLength) {
      responseHeaders['Content-Length'] = contentLength;
    }

    if (isDownload || isSvg) {
      responseHeaders['Content-Disposition'] = `attachment; filename="slack_file_${safeFileId}"`;
    } else {
      responseHeaders['Content-Disposition'] = 'inline';
    }
    if (isSvg) {
      responseHeaders['Content-Security-Policy'] = "sandbox; default-src 'none'";
    }

    return new NextResponse(body as any, {
      status: 200,
      headers: responseHeaders,
    });
  } catch (err: any) {
    console.error('Error en proxy de archivos Slack:', err);
    return NextResponse.json(
      { error: err?.message || 'Error interno del servidor en el proxy de archivos' },
      { status: 500 }
    );
  }
}
