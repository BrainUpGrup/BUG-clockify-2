import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  describeDurationInput,
  formatMinutes,
  formatSecondsToTimer,
  parseDurationToMinutes,
} from '@/lib/utils';

describe('DM-06 Shorthands de tiempo', () => {
  it('interpreta enteros cortos (1..8) como horas completas', () => {
    assert.equal(parseDurationToMinutes('1'), 60);
    assert.equal(parseDurationToMinutes('3'), 180);
    assert.equal(parseDurationToMinutes('8'), 480);
  });

  it('interpreta shorthands compactos HMM y HHMM de 3 y 4 cifras', () => {
    assert.equal(parseDurationToMinutes('145'), 105);
    assert.equal(parseDurationToMinutes('330'), 210);
    assert.equal(parseDurationToMinutes('830'), 510);
    assert.equal(parseDurationToMinutes('1030'), 630);
  });

  it('interpreta enteros entre 9 y 59 como minutos sueltos', () => {
    assert.equal(parseDurationToMinutes('9'), 9);
    assert.equal(parseDurationToMinutes('15'), 15);
    assert.equal(parseDurationToMinutes('45'), 45);
  });

  it('interpreta correctamente formatos HH:MM, Xh Ym y decimales', () => {
    assert.equal(parseDurationToMinutes('2:30'), 150);
    assert.equal(parseDurationToMinutes('2h 15m'), 135);
    assert.equal(parseDurationToMinutes('1.5h'), 90);
    assert.equal(parseDurationToMinutes('2.5'), 150);
    assert.equal(parseDurationToMinutes('2,5'), 150);
    assert.equal(parseDurationToMinutes('3,30'), 210);
    assert.equal(parseDurationToMinutes('3.15'), 195);
  });

  it('devuelve 0 ante entradas vacías o no válidas', () => {
    assert.equal(parseDurationToMinutes(''), 0);
    assert.equal(parseDurationToMinutes('   '), 0);
    assert.equal(parseDurationToMinutes('abc'), 0);
  });

  it('formatea minutos y segundos en formato legible y de cronómetro', () => {
    assert.equal(formatMinutes(0), '0m');
    assert.equal(formatMinutes(-5), '0m');
    assert.equal(formatMinutes(45), '45m');
    assert.equal(formatMinutes(120), '2h');
    assert.equal(formatMinutes(210), '3h 30m');

    assert.equal(formatSecondsToTimer(0), '00:00:00');
    assert.equal(formatSecondsToTimer(3665), '01:01:05');
  });

  it('muestra aviso en entradas ambiguas como 2.50 o 45', () => {
    const dec = describeDurationInput('2.50');
    assert.equal(dec.minutes, 170);
    assert.ok(dec.hint && dec.hint.includes('horas:minutos'));

    const mins = describeDurationInput('45');
    assert.equal(mins.minutes, 45);
    assert.ok(mins.hint && mins.hint.includes('45h'));
  });
});
