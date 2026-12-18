import type { SelectOption } from '@/components/ui/app-select';
import type { UserRole } from '@/types/database';

export const ROLE_FILTER_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todos los roles' },
  { value: 'superadmin', label: 'Superadmin' },
  { value: 'admin', label: 'Admin (Amo de llaves)' },
  { value: 'coordinator', label: 'Coordinadores' },
  { value: 'employee', label: 'Empleados' },
];

export const STATUS_FILTER_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todos los estados' },
  { value: 'active', label: 'Activo' },
  { value: 'pending', label: 'Pendiente' },
  { value: 'rejected', label: 'Rechazado' },
];

export const CREATE_ROLE_OPTIONS: SelectOption[] = [
  { value: 'employee', label: 'Empleado' },
  { value: 'coordinator', label: 'Coordinador/a de Turno' },
  { value: 'admin', label: 'Admin (Amo de llaves)' },
];

export const KEYMASTER_CREATE_ROLE_OPTIONS: SelectOption[] = [
  { value: 'employee', label: 'Empleado' },
  { value: 'coordinator', label: 'Coordinador/a de Turno' },
];

export const EDIT_ROLE_OPTIONS: SelectOption[] = [
  { value: 'employee', label: 'Empleado' },
  { value: 'coordinator', label: 'Coordinador/a' },
  { value: 'admin', label: 'Admin (Amo de llaves)' },
];

export const SUPERADMIN_READONLY_ROLE_OPTIONS: SelectOption[] = [
  { value: 'superadmin', label: 'Superadmin (Único)' },
];

export const KEYMASTER_EDIT_ROLE_OPTIONS: SelectOption[] = [
  { value: 'employee', label: 'Empleado' },
  { value: 'coordinator', label: 'Coordinador/a' },
];

export const EDIT_STATUS_OPTIONS: SelectOption[] = [
  { value: 'active', label: 'Activo' },
  { value: 'pending', label: 'Pendiente' },
  { value: 'rejected', label: 'Rechazado' },
];

export type AdminTab = 'users' | 'create_user' | 'audit' | 'health';

export interface OtpResetModalData {
  email: string;
  fullName: string;
  tempPassword: string;
}

export interface CreateUserPreset {
  role: UserRole;
  department: string;
  key: number;
}

export function formatMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function generatePassword(length = 14): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789!@#$%&*';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}
