export type UserRole = 'superadmin' | 'admin' | 'coordinator' | 'employee';
export type ProfileStatus = 'active' | 'pending' | 'rejected';
export type ClientType = 'cuota' | 'puntual';
export type EntryComputeType = 'cuota' | 'puntual';
export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditLog {
  id: string;
  user_id?: string | null;
  user_email: string;
  user_role: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  details?: Record<string, any>;
  ip_address?: string | null;
  severity: AuditSeverity;
  created_at: string;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  status?: ProfileStatus; // 'active' | 'pending' | 'rejected'
  department?: string;
  avatar_url?: string;
  created_at: string;
  password_configured?: boolean; // false si requiere reinicio obligatorio de contraseña (OTP)
  temp_password?: string; // Contraseña temporal de un solo uso
  custom_password?: string; // Contraseña personalizada configurada por el usuario
}

export interface CompanyQuotaActivity {
  id: string;
  title: string;
  hours?: number | null;
}

export interface Company {
  id: string;
  name: string;
  client_code?: string; // Código único BU-XXX (Área Clientes V3)
  client_type: ClientType; // 'cuota' o 'puntual'
  monthly_hours_quota: number | null; // Cuota mensual en horas (ej. 15 horas)
  cif?: string; // CIF / NIF del cliente
  legal_name?: string; // Razón social completa
  fiscal_address?: string;
  postal_code?: string;
  city?: string;
  province?: string;
  country?: string;
  contact_name?: string; // Persona o cargo de contacto
  contact_email?: string; // Email de contacto
  billing_email?: string; // Email de facturación
  notifications_email?: string; // Email independiente de avisos de archivos
  assigned_pm_id?: string | null; // PM asignada (FK profiles.id)
  account_manager?: string; // Responsable de cuenta en Brain Up
  internal_inbox_email?: string; // Buzón interno Brain Up para esta cuenta
  other_contacts?: Array<{ name: string; role?: string; email?: string; phone?: string }>;
  internal_notes?: string; // Notas privadas solo visibles a Admin/PM
  drive_root_folder_id?: string;
  drive_queue_folder_id?: string;
  logo_url?: string; // URL o Base64 del logo de la empresa
  quota_activities?: CompanyQuotaActivity[] | null; // Desglose de actividades a las que se dedican las horas
  is_active: boolean;
  created_at: string;
}

export interface TimeEntry {
  id: string;
  user_id: string;
  company_id: string;
  work_date: string; // YYYY-MM-DD
  start_time: string | null;
  end_time: string | null;
  duration_minutes: number;
  description: string | null;
  compute_type: EntryComputeType; // 'cuota' (computa a la cuota) | 'puntual' (horas extra/fuera de cuota)
  created_at: string;
  company?: Company;
  profile?: Profile;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: {
          id: string;
          full_name: string;
          email: string;
          role?: UserRole;
          avatar_url?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          role?: UserRole;
          avatar_url?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      companies: {
        Row: Company;
        Insert: {
          id?: string;
          name: string;
          client_type?: ClientType;
          monthly_hours_quota?: number | null;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          client_type?: ClientType;
          monthly_hours_quota?: number | null;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      time_entries: {
        Row: TimeEntry;
        Insert: {
          id?: string;
          user_id: string;
          company_id: string;
          work_date?: string;
          start_time?: string | null;
          end_time?: string | null;
          duration_minutes: number;
          description?: string | null;
          compute_type?: EntryComputeType;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          company_id?: string;
          work_date?: string;
          start_time?: string | null;
          end_time?: string | null;
          duration_minutes?: number;
          description?: string | null;
          compute_type?: EntryComputeType;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'time_entries_user_id_fkey';
            columns: ['user_id'];
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'time_entries_company_id_fkey';
            columns: ['company_id'];
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          }
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_coordinator: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
    };
    Enums: {
      user_role: UserRole;
      client_type: ClientType;
      entry_compute_type: EntryComputeType;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
