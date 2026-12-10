import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateMonthWorkdayPace,
  computeMonthlyQuotasSummary,
  evaluateCompanyQuota,
} from '@/lib/quota-math';
import type { Company } from '@/types/database';

function makeCompany(id: string, name: string, quotaHours: number, type: 'cuota' | 'puntual' = 'cuota'): Company {
  return {
    id,
    name,
    client_type: type,
    monthly_hours_quota: quotaHours,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
  };
}

describe('DM-09 Cálculo de cuotas vs puntuales', () => {
  it('calcula el ritmo de días laborables lunes-viernes del mes', () => {
    // Noviembre 2026 empieza en domingo 1; hasta lunes 16 han pasado 11 días L-V de 21 totales
    const pace = calculateMonthWorkdayPace(2026, 11, 16);
    assert.ok(pace > 50 && pace < 55);
    assert.equal(calculateMonthWorkdayPace(2026, 11, 30), 100);
  });

  it('detecta cuota cumplida al milímetro (delta = 0)', () => {
    const res = evaluateCompanyQuota({
      monthlyHoursQuota: 10,
      cuotaMinutes: 600,
      puntualMinutes: 120,
      expectedPercent: 75,
      isMonthInProgress: true,
    });

    assert.equal(res.targetMin, 600);
    assert.equal(res.deltaMin, 0);
    assert.equal(res.totalMin, 720);
    assert.equal(res.status, 'exact');
    assert.equal(res.statusLabel, 'CUOTA CUMPLIDA');
  });

  it('separa horas puntuales sin inflar la bolsa contratada y detecta pasados', () => {
    const over = evaluateCompanyQuota({
      monthlyHoursQuota: 8,
      cuotaMinutes: 510, // 8h 30m
      puntualMinutes: 90,
      expectedPercent: 80,
      isMonthInProgress: true,
    });
    assert.equal(over.status, 'over');
    assert.equal(over.deltaMin, 30);
    assert.equal(over.deltaLabel, '+30m');

    // Con 4h cuota (240m) y 10h puntual (600m) sobre bolsa 8h (480m), NO está pasado
    const withPuntual = evaluateCompanyQuota({
      monthlyHoursQuota: 8,
      cuotaMinutes: 240,
      puntualMinutes: 600,
      expectedPercent: 60,
      isMonthInProgress: true,
    });
    assert.equal(withPuntual.deltaMin, -240);
    assert.equal(withPuntual.status, 'on_pace');
  });

  it('marca clientes al límite (>=85%) y retrasados por ritmo', () => {
    const limit = evaluateCompanyQuota({
      monthlyHoursQuota: 10,
      cuotaMinutes: 540, // 90%
      expectedPercent: 80,
      isMonthInProgress: true,
    });
    assert.equal(limit.status, 'limit');

    const behind = evaluateCompanyQuota({
      monthlyHoursQuota: 10,
      cuotaMinutes: 120, // 20% cuando toca 60%
      expectedPercent: 60,
      isMonthInProgress: true,
    });
    assert.equal(behind.status, 'behind');
    assert.equal(behind.onPace, false);
  });

  it('resume la cartera mensual contando faltantes, sobrantes y exactos', () => {
    const companies: Company[] = [
      makeCompany('c1', 'Exacta', 10, 'cuota'),
      makeCompany('c2', 'Pasada', 5, 'cuota'),
      makeCompany('c3', 'Retrasada', 20, 'cuota'),
      makeCompany('c4', 'Puntual Pura', 0, 'puntual'),
    ];

    const summary = computeMonthlyQuotasSummary({
      companies,
      expectedPercent: 70,
      isMonthInProgress: true,
      monthEntries: [
        { company_id: 'c1', duration_minutes: 600, compute_type: 'cuota' },
        { company_id: 'c2', duration_minutes: 330, compute_type: 'cuota' },
        { company_id: 'c3', duration_minutes: 120, compute_type: 'cuota' },
        { company_id: 'c4', duration_minutes: 180, compute_type: 'puntual' },
      ],
    });

    assert.equal(summary.cuotaMinutes, 1050);
    assert.equal(summary.puntualMinutes, 180);
    assert.equal(summary.totalMinutes, 1230);
    assert.equal(summary.exactoCount, 1);
    assert.equal(summary.sobranCount, 1);
    assert.equal(summary.faltanCount, 1);
    assert.equal(summary.quotasBreakdown.length, 3);
  });
});
