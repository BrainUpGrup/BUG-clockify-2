import type jsPDF from 'jspdf';
import type autoTable from 'jspdf-autotable';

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
 * Carga bajo demanda `xlsx` compatible con bundles Next.js y entorno Node ESM.
 */
export async function loadXlsxModule(): Promise<typeof import('xlsx')> {
  const mod = await import('xlsx');
  const modAny = mod as unknown as {
    utils?: typeof mod.utils;
    default?: typeof mod;
  };
  return modAny.utils ? mod : modAny.default || mod;
}
