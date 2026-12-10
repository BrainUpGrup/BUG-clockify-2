/**
 * Exportación a demanda de Movimientos del Área de Clientes V3 a Excel (.xlsx) y PDF (A4 vertical IAIAHUB).
 * Todas las fechas se presentan en hora oficial Europe/Madrid.
 */

import { ClientAreaCompany, ClientFileMovement, ClientMovementEventType } from '@/types/client-area';
import { formatMadridDateTime } from '@/lib/client-area/time';

export const MOVEMENT_EVENT_LABELS: Record<ClientMovementEventType, string> = {
  queue_upload: 'Subida a cola privada',
  pm_direct_upload: 'Subida directa Project Manager',
  published: 'Publicado para cliente',
  client_upload: 'Subida de cliente',
  download_requested: 'Descarga solicitada',
  download_started: 'Descarga iniciada',
  download_completed: 'Descarga completada',
  download_failed: 'Descarga fallida',
  expiry_changed: 'Caducidad modificada',
  expired: 'Archivo caducado',
  withdrawn: 'Retirado del portal',
  republished: 'Republicado',
  deleted: 'Eliminado de cola',
  folder_created: 'Carpeta creada',
  folder_renamed: 'Carpeta renombrada',
  email_sent: 'Correo enviado',
  email_failed: 'Correo con error',
  account_changed: 'Cambio de interlocutor',
};

const PARTY_LABELS: Record<ClientFileMovement['party'], string> = {
  brainup: 'Brain Up Grup',
  client: 'Cliente',
  system: 'Sistema automático',
};

function sanitizeExcelCell(val: string): string {
  const s = val || '';
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

export async function exportMovementsToExcel(params: {
  company: ClientAreaCompany;
  movements: ClientFileMovement[];
  periodLabel: string;
}) {
  const XLSX = await import('xlsx');
  const rows = params.movements.map((m, idx) => ({
    '#': idx + 1,
    'Fecha y hora (Europe/Madrid)': formatMadridDateTime(m.created_at, false),
    'Movimiento': MOVEMENT_EVENT_LABELS[m.event_type] || m.event_type,
    'Realizado por': sanitizeExcelCell(m.actor_name),
    'Parte': PARTY_LABELS[m.party] || m.party,
    'Rol': m.actor_role,
    'Archivo': sanitizeExcelCell(m.file_name || '—'),
    'Carpeta': sanitizeExcelCell(m.folder_path || '—'),
    'Detalle': sanitizeExcelCell(
      typeof m.details?.summary === 'string'
        ? m.details.summary
        : typeof m.details?.description === 'string'
        ? m.details.description
        : ''
    ),
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 22 },
    { wch: 24 },
    { wch: 24 },
    { wch: 18 },
    { wch: 14 },
    { wch: 32 },
    { wch: 28 },
    { wch: 44 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Movimientos');

  const safeCode = (params.company.client_code || 'BU').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeName = params.company.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28);
  const fileName = `IAIAHUB_Movimientos_${safeCode}_${safeName}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export async function exportMovementsToPDF(params: {
  company: ClientAreaCompany;
  movements: ClientFileMovement[];
  periodLabel: string;
}) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const indigo: [number, number, number] = [25, 22, 84];
  const purple: [number, number, number] = [142, 14, 117];
  const lilacBg: [number, number, number] = [248, 246, 252];
  const lilacBorder: [number, number, number] = [216, 207, 240];

  // Banner superior corporativo degradado
  const steps = 24;
  const startX = 14;
  const startY = 10;
  const headerW = 182;
  const headerH = 23;
  doc.setFillColor(...indigo);
  doc.roundedRect(startX, startY, 10, headerH, 2.5, 2.5, 'F');
  doc.setFillColor(...purple);
  doc.roundedRect(startX + headerW - 10, startY, 10, headerH, 2.5, 2.5, 'F');
  const innerW = headerW - 5;
  const stepW = innerW / steps;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    doc.setFillColor(
      Math.round(indigo[0] + (purple[0] - indigo[0]) * t),
      Math.round(indigo[1] + (purple[1] - indigo[1]) * t),
      Math.round(indigo[2] + (purple[2] - indigo[2]) * t)
    );
    doc.rect(startX + 2.5 + i * stepW, startY, stepW + 0.2, headerH, 'F');
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(233, 213, 255);
  doc.text('IAIAHUB • ÁREA DE CLIENTES V3 • INFORME AUDITABLE DE MOVIMIENTOS', 19, startY + 5.8);

  doc.setFontSize(11.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`${params.company.client_code} · ${params.company.name}`.slice(0, 62), 19, startY + 12.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(235, 228, 250);
  doc.text(
    `Periodo: ${params.periodLabel}   |   Registros: ${params.movements.length}   |   Emisión: ${formatMadridDateTime(new Date().toISOString())}`,
    19,
    startY + 18.6
  );

  // Tabla cronológica
  const bodyRows =
    params.movements.length > 0
      ? params.movements.map((m) => [
          formatMadridDateTime(m.created_at, false),
          MOVEMENT_EVENT_LABELS[m.event_type] || m.event_type,
          `${m.actor_name}\n(${PARTY_LABELS[m.party] || m.party})`,
          m.file_name || '—',
          m.folder_path || (typeof m.details?.summary === 'string' ? m.details.summary : '—'),
        ])
      : [['—', 'Sin movimientos', '—', '—', 'No hay registros en el periodo seleccionado.']];

  autoTable(doc, {
    startY: 38,
    margin: { left: 14, right: 14, top: 20, bottom: 18 },
    showHead: 'everyPage',
    head: [['FECHA (MADRID)', 'MOVIMIENTO', 'REALIZADO POR', 'ARCHIVO', 'CARPETA / CONTEXTO']],
    body: bodyRows,
    theme: 'plain',
    headStyles: {
      fillColor: indigo,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
      cellPadding: 2.8,
      valign: 'middle',
    },
    bodyStyles: {
      fontSize: 6.7,
      cellPadding: 2.6,
      textColor: [31, 41, 55],
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: lilacBg,
    },
    columnStyles: {
      0: { cellWidth: 26 },
      1: { cellWidth: 32, fontStyle: 'bold', textColor: purple },
      2: { cellWidth: 32 },
      3: { cellWidth: 42, fontStyle: 'bold' },
      4: { cellWidth: 50 },
    },
    didDrawCell: (data) => {
      if (data.section === 'head' && data.column.index === 4) {
        doc.setFillColor(...purple);
        doc.rect(14, data.cell.y + data.cell.height - 0.55, 182, 0.55, 'F');
      }
    },
  });

  // Pie oficial en todas las páginas
  const pageCount = (doc.internal as unknown as { getNumberOfPages: () => number }).getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...lilacBorder);
    doc.setLineWidth(0.3);
    doc.line(14, 285.5, 196, 285.5);
    doc.setFontSize(6.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('IAIAHUB • Brain Up Grup S.L.', 14, 290.5);
    doc.text(`Página ${i} de ${pageCount}`, 196, 290.5, { align: 'right' });
  }

  const safeCode = (params.company.client_code || 'BU').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeName = params.company.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28);
  doc.save(`IAIAHUB_Movimientos_${safeCode}_${safeName}.pdf`);
}
