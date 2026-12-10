import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { loadXlsxModule } from '@/lib/export-loaders';
import {
  exportMovementsToExcel,
  exportMovementsToPDF,
  MOVEMENT_EVENT_LABELS,
} from '@/lib/client-area/exports';
import {
  exportCompanyReportToExcel,
  exportCompanyReportToPDF,
  exportEmployeeReportToExcel,
  exportEmployeeReportToPDF,
  exportGeneralReportToExcel,
  exportGeneralReportToPDF,
  sanitizeExcelText,
} from '@/lib/export-reports';
import type { ClientAreaCompany, ClientFileMovement } from '@/types/client-area';
import type { Company, Profile, TimeEntry } from '@/types/database';

describe('Generadores de PDF y Excel', () => {
  let origCwd = process.cwd();
  let tmpDir = '';

  beforeEach(() => {
    origCwd = process.cwd();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brainup-exports-'));
    process.chdir(tmpDir);
  });

  afterEach(() => {
    process.chdir(origCwd);
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  const sampleCompany: Company = {
    id: 'comp-1',
    name: 'Cliente Cuota Alpha',
    client_type: 'cuota',
    monthly_hours_quota: 10,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
  };

  const sampleEmployee: Profile = {
    id: 'emp-1',
    full_name: 'Laura Martínez',
    email: 'laura@brainupgrup.com',
    role: 'employee',
    status: 'active',
    department: 'Diseño',
    created_at: '2026-01-01T00:00:00Z',
  };

  const sampleEntries: TimeEntry[] = [
    {
      id: 'ent-1',
      user_id: sampleEmployee.id,
      company_id: sampleCompany.id,
      work_date: '2026-12-03',
      start_time: '2026-12-03T09:00:00Z',
      end_time: '2026-12-03T12:00:00Z',
      duration_minutes: 180,
      description: 'Diseño de creatividades campaña',
      compute_type: 'cuota',
      created_at: '2026-12-03T10:00:00Z',
      company: sampleCompany,
      profile: sampleEmployee,
    },
    {
      id: 'ent-2',
      user_id: sampleEmployee.id,
      company_id: sampleCompany.id,
      work_date: '2026-12-04',
      start_time: '2026-12-04T11:00:00Z',
      end_time: '2026-12-04T12:30:00Z',
      duration_minutes: 90,
      description: 'Landing especial Navidad',
      compute_type: 'puntual',
      created_at: '2026-12-04T12:00:00Z',
      company: sampleCompany,
      profile: sampleEmployee,
    },
  ];

  it('neutraliza intentos de CSV/Excel Formula Injection en sanitizeExcelText', () => {
    assert.equal(sanitizeExcelText('=SUM(A1:A5)'), "'=SUM(A1:A5)");
    assert.equal(sanitizeExcelText('+cmd|calc'), "'+cmd|calc");
    assert.equal(sanitizeExcelText('-1+1'), "'-1+1");
    assert.equal(sanitizeExcelText('@SUM(1,2)'), "'@SUM(1,2)");
    assert.equal(sanitizeExcelText('Tarea normal'), 'Tarea normal');
    assert.equal(sanitizeExcelText(null), '');
  });

  it('genera libros .xlsx válidos para informe general, empresa y empleado', async () => {
    const XLSX = await loadXlsxModule();

    await exportGeneralReportToExcel({
      monthName: 'Diciembre',
      year: 2026,
      companies: [sampleCompany],
      employees: [sampleEmployee],
      entries: sampleEntries,
    });

    await exportCompanyReportToExcel(sampleCompany, {
      monthName: 'Diciembre',
      year: 2026,
      entries: sampleEntries,
    });

    await exportEmployeeReportToExcel(sampleEmployee, {
      monthName: 'Diciembre',
      year: 2026,
      entries: sampleEntries,
    });

    const xlsxFiles = fs.readdirSync(tmpDir).filter((f) => f.endsWith('.xlsx'));
    assert.equal(xlsxFiles.length, 3);

    const genFile = xlsxFiles.find((f) => f.includes('Excel_General_'));
    assert.ok(genFile);
    const wb = XLSX.read(fs.readFileSync(path.join(tmpDir, genFile)), { type: 'buffer' });
    assert.ok(wb.SheetNames.includes('Balance Cuotas Clientes'));
    assert.ok(wb.SheetNames.includes('Registro Detallado'));
    assert.ok(wb.SheetNames.includes('Rendimiento por Empleado'));

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Balance Cuotas Clientes']);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]['Empresa / Cliente'], 'Cliente Cuota Alpha');
    assert.equal(rows[0]['Horas Cuota Consumidas'], 3);
    assert.equal(rows[0]['Horas Puntuales / Extras'], 1.5);
  });

  it('genera documentos PDF A4 válidos (%PDF-) para general, empresa y empleado', async () => {
    await exportGeneralReportToPDF({
      monthName: 'Diciembre',
      year: 2026,
      companies: [sampleCompany],
      employees: [sampleEmployee],
      entries: sampleEntries,
    });

    await exportCompanyReportToPDF(sampleCompany, {
      monthName: 'Diciembre',
      year: 2026,
      entries: sampleEntries,
    });

    await exportEmployeeReportToPDF(sampleEmployee, {
      monthName: 'Diciembre',
      year: 2026,
      entries: sampleEntries,
      companies: [sampleCompany],
    });

    const pdfOutDir = path.join(tmpDir, '.system_generated');
    const pdfFiles = fs.existsSync(pdfOutDir)
      ? fs.readdirSync(pdfOutDir).filter((f) => f.endsWith('.pdf'))
      : [];
    assert.equal(pdfFiles.length, 3);

    for (const file of pdfFiles) {
      const buf = fs.readFileSync(path.join(pdfOutDir, file));
      assert.ok(buf.byteLength > 1000);
      assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
    }
  });

  it('exporta historial de movimientos del Área de Clientes a Excel y PDF válidos', async () => {
    const XLSX = await loadXlsxModule();

    const clientComp: ClientAreaCompany = {
      id: 'comp-1',
      name: 'Cliente Cuota Alpha',
      client_code: 'BU-001',
      is_active: true,
    };

    const movements: ClientFileMovement[] = [
      {
        id: 'mov-1',
        company_id: 'comp-1',
        event_type: 'published',
        actor_name: 'Ana Coordinadora',
        actor_role: 'coordinator',
        party: 'brainup',
        file_name: 'arte-final.pdf',
        folder_path: 'Entregables/Diciembre',
        details: { summary: 'Publicado al portal con caducidad 7d' },
        created_at: '2026-12-09T09:15:00Z',
      },
    ];

    assert.equal(MOVEMENT_EVENT_LABELS.published, 'Publicado para cliente');

    await exportMovementsToExcel({
      company: clientComp,
      movements,
      periodLabel: 'Diciembre 2026',
    });

    await exportMovementsToPDF({
      company: clientComp,
      movements,
      periodLabel: 'Diciembre 2026',
    });

    const files = fs.readdirSync(tmpDir);
    const xlsxFile = files.find((f) => f.endsWith('.xlsx'));
    const pdfFile = files.find((f) => f.endsWith('.pdf'));

    assert.ok(xlsxFile);
    assert.ok(pdfFile);

    const wb = XLSX.read(fs.readFileSync(path.join(tmpDir, xlsxFile)), { type: 'buffer' });
    assert.ok(wb.SheetNames.includes('Movimientos'));
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Movimientos']);
    assert.equal(rows[0]['Archivo'], 'arte-final.pdf');
    assert.equal(rows[0]['Movimiento'], 'Publicado para cliente');

    const pdfBuf = fs.readFileSync(path.join(tmpDir, pdfFile));
    assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  });
});
