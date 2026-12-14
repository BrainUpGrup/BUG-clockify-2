import type jsPDF from 'jspdf';
import type autoTable from 'jspdf-autotable';

export interface ExcelSheetDefinition {
  name: string;
  rows: Array<Record<string, unknown>>;
  colWidths?: number[];
}

/**
 * Carga bajo demanda `jspdf` y `jspdf-autotable` resolviendo de forma uniforme
 * tanto empaquetadores ESM (Next.js/Webpack) como entornos CommonJS/Node.
 */
export async function loadPdfModules(): Promise<{
  jsPDF: typeof jsPDF;
  autoTable: typeof autoTable;
}> {
  const [jspdfMod, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const jspdfAny = jspdfMod as unknown as {
    jsPDF?: typeof jsPDF;
    default?: typeof jsPDF | { jsPDF?: typeof jsPDF };
  };
  const jsPDFCtor =
    jspdfAny.jsPDF ||
    (typeof jspdfAny.default === 'function'
      ? jspdfAny.default
      : jspdfAny.default?.jsPDF);

  const autoAny = autoTableMod as unknown as {
    autoTable?: typeof autoTable;
    default?: typeof autoTable | { default?: typeof autoTable };
  };
  const autoTableFn =
    typeof autoAny.default === 'function'
      ? autoAny.default
      : typeof autoAny.default === 'object' && typeof autoAny.default?.default === 'function'
      ? autoAny.default.default
      : autoAny.autoTable;

  if (!jsPDFCtor || !autoTableFn) {
    throw new Error('No se pudieron inicializar los módulos de generación PDF.');
  }

  return { jsPDF: jsPDFCtor, autoTable: autoTableFn };
}

/**
 * Carga bajo demanda `exceljs` compatible con bundles Next.js y entorno Node ESM.
 */
export async function loadExcelJsModule(): Promise<typeof import('exceljs')> {
  const mod = await import('exceljs');
  const modAny = mod as unknown as {
    Workbook?: typeof mod.Workbook;
    default?: typeof mod;
  };
  return modAny.Workbook ? mod : modAny.default || mod;
}

/**
 * Genera y descarga/escribe un libro `.xlsx` multi-pestaña usando `exceljs`
 * (sin vulnerabilidades conocidas de `xlsx`).
 */
export async function exportSheetsToExcelFile(
  fileName: string,
  sheets: ExcelSheetDefinition[]
): Promise<void> {
  const ExcelJS = await loadExcelJsModule();
  const wb = new ExcelJS.Workbook();

  for (const sheet of sheets) {
    const safeSheetName = sheet.name.replace(/[*?:\\/[\]]/g, '').slice(0, 31) || 'Hoja';
    const ws = wb.addWorksheet(safeSheetName);

    if (sheet.rows.length > 0) {
      const headers = Object.keys(sheet.rows[0]);
      ws.columns = headers.map((header, idx) => ({
        header,
        key: header,
        width: sheet.colWidths?.[idx] || 20,
      }));
      ws.getRow(1).font = { bold: true };
      ws.addRows(sheet.rows);
    }
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  await wb.xlsx.writeFile(fileName);
}
