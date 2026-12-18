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

describe('DM-09 Cálculo de cuotas y 7 fases oficiales de Coordinación', () => {
  it('calcula el ritmo de días laborables lunes-viernes del mes', () => {
    // Noviembre 2026 empieza en domingo 1; hasta lunes 16 han pasado 11 días L-V de 21 totales
    const pace = calculateMonthWorkdayPace(2026, 11, 16);
    assert.ok(pace > 50 && pace < 55);
    assert.equal(calculateMonthWorkdayPace(2026, 11, 30), 100);
  });

  it('detecta Cuota cumplida (100% exacto cuando delta = 0)', () => {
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
    assert.equal(res.statusLabel, 'Cuota cumplida');
    assert.equal(res.deltaLabel, '100% exacto');
  });

  it('separa horas puntuales / extras sin inflar la cuota pactada y detecta PASADOS', () => {
    const over = evaluateCompanyQuota({
      monthlyHoursQuota: 8,
      cuotaMinutes: 510, // 8h 30m
      puntualMinutes: 90,
      expectedPercent: 80,
      isMonthInProgress: true,
    });
    assert.equal(over.status, 'over');
    assert.equal(over.statusLabel, 'PASADOS');
    assert.equal(over.deltaMin, 30);
    assert.equal(over.deltaLabel, '+30m');

    // Con 4h cuota (240m = 50%) y 10h puntual (600m) sobre bolsa 8h (480m), NO está PASADOS -> Alerta
    const withPuntual = evaluateCompanyQuota({
      monthlyHoursQuota: 8,
      cuotaMinutes: 240,
      puntualMinutes: 600,
      expectedPercent: 60,
      isMonthInProgress: true,
    });
    assert.equal(withPuntual.deltaMin, -240);
    assert.equal(withPuntual.status, 'alert');
    assert.equal(withPuntual.statusLabel, 'Alerta');
    assert.equal(withPuntual.deltaLabel, 'quedan 4h');
  });

  it('clasifica las 7 fases oficiales: En proceso, En ritmo, Alerta, Al límite y Perfecto (cierre)', () => {
    const inProgress = evaluateCompanyQuota({
      monthlyHoursQuota: 10,
      cuotaMinutes: 60, // 10%
      isMonthInProgress: true,
    });
    assert.equal(inProgress.status, 'in_progress');
    assert.equal(inProgress.statusLabel, 'En proceso');
    assert.equal(inProgress.deltaLabel, 'quedan 9h');

    const onPace = evaluateCompanyQuota({
      monthlyHoursQuota: 10,
      cuotaMinutes: 180, // 30%
      isMonthInProgress: true,
    });
    assert.equal(onPace.status, 'on_pace');
    assert.equal(onPace.statusLabel, 'En ritmo');
    assert.equal(onPace.deltaLabel, 'quedan 7h');

    const alert = evaluateCompanyQuota({
      monthlyHoursQuota: 10,
      cuotaMinutes: 300, // 50%
      isMonthInProgress: true,
    });
    assert.equal(alert.status, 'alert');
    assert.equal(alert.statusLabel, 'Alerta');
    assert.equal(alert.deltaLabel, 'quedan 5h');

    const limit = evaluateCompanyQuota({
      monthlyHoursQuota: 10,
      cuotaMinutes: 480, // 80%
      isMonthInProgress: true,
    });
    assert.equal(limit.status, 'limit');
    assert.equal(limit.statusLabel, 'Al límite');
    assert.equal(limit.deltaLabel, 'quedan 2h');

    const perfectClosed = evaluateCompanyQuota({
      monthlyHoursQuota: 4,
      cuotaMinutes: 14, // ahorro 3h 46m al cerrar mes
      isMonthInProgress: false,
      isEndOrClosedMonth: true,
    });
    assert.equal(perfectClosed.status, 'perfect');
    assert.equal(perfectClosed.statusLabel, 'Perfecto');
    assert.equal(perfectClosed.deltaLabel, 'ahorro 3h 46m');
  });

  it('resume la cartera mensual contando las fases oficiales', () => {
    const companies: Company[] = [
      makeCompany('c1', 'Cumplida', 10, 'cuota'),
      makeCompany('c2', 'Pasada', 5, 'cuota'),
      makeCompany('c3', 'EnProceso', 20, 'cuota'),
      makeCompany('c4', 'AlLimite', 10, 'cuota'),
      makeCompany('c5', 'Puntual Pura', 0, 'puntual'),
    ];

    const summary = computeMonthlyQuotasSummary({
      companies,
      expectedPercent: 70,
      isMonthInProgress: true,
      monthEntries: [
        { company_id: 'c1', duration_minutes: 600, compute_type: 'cuota' }, // 100% -> Cuota cumplida
        { company_id: 'c2', duration_minutes: 330, compute_type: 'cuota' }, // 110% -> PASADOS
        { company_id: 'c3', duration_minutes: 120, compute_type: 'cuota' }, // 10% -> En proceso
        { company_id: 'c4', duration_minutes: 480, compute_type: 'cuota' }, // 80% -> Al límite
        { company_id: 'c5', duration_minutes: 180, compute_type: 'puntual' },
      ],
    });

    assert.equal(summary.cuotaMinutes, 1530);
    assert.equal(summary.puntualMinutes, 180);
    assert.equal(summary.totalMinutes, 1710);
    assert.equal(summary.exactCount, 1);
    assert.equal(summary.overCount, 1);
    assert.equal(summary.inProgressCount, 1);
    assert.equal(summary.limitCount, 1);
    assert.equal(summary.quotasBreakdown.length, 4);
  });
});
