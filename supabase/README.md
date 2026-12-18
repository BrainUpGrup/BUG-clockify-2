# Migraciones SQL Ordenadas • Brain Up Clockify

Esta carpeta reúne de forma secuencial las 21 migraciones SQL del proyecto para garantizar que cualquier entorno nuevo o de staging aplique primero los esquemas base y después los blindajes de seguridad RLS/WORM sin dejar políticas `USING (true)` activas.

## Orden de ejecución (`0001` -> `0021`)

1. `0001_schema.sql`: Tablas base (`profiles`, `companies`, `time_entries`) y función `is_coordinator()`.
2. `0002_schema_app_and_hosting.sql`: Tablas `hosting_services`, `taskflow_items`, `taskflow_lists`, `taskflow_postits`.
3. `0003_schema_audit_logs.sql`: Auditoría inmutable WORM (`audit_logs`) y RPC `log_audit_event()`.
4. `0004_schema_chat.sql`: Tablas y Realtime para Brain Chat.
5. `0005_schema_files_portal.sql`: Tablas del portal de archivos interno/cliente.
6. `0006_schema_slack.sql`: Tablas de integración con Slack.
7. `0007_migration_company_logo.sql`: Soporte de logotipo por empresa.
8. `0008_migration_company_quota_activities.sql`: Desglose de actividades de cuota mensual.
9. `0009_migration_client_area_v3.sql`: Área de Clientes V3, cuentas, carpetas, publicaciones, WORM `client_file_movements` y `client_email_logs`.
10. `0010_migration_fix_pending_registration.sql`: Bloqueo de cuentas pendientes en registro.
11. `0011_migration_rotate_superadmin.sql`: Ajuste de trigger y rotación de Super Admin.
12. `0012_seal_password_vault_safe.sql`: Cierre seguro de la bóveda `profile_passwords`.
13. `0013_shield_database_rls.sql`: Endurecimiento de políticas RLS generales.
14. `0014_shield_segment7_hardening.sql`: Blindaje integral Segmento 7.
15. `0015_migration_zero_trust_rls.sql`: Cierre Zero-Trust RLS para `hosting_services`, `taskflow_*`, etc.
16. `0016_emergency_fix_restore_operations.sql`: Restauración operativa de RPCs y políticas validadas.
17. `0017_migration_v4_5_persistence_hardening.sql`: `user_hub_preferences`, `user_notifications` y `login_rate_limits` (Zero-Trust RLS).
18. `0018_migration_v4_7_sync_and_cron.sql`: `active_timers` y `automation_job_state` (Zero-Trust RLS).

19. `0019_hash_passwords_and_drop_legacy.sql`: Cifrado `bcrypt` (`pgcrypto`) en `profile_passwords`, limpieza de claves fijas en `authenticate_employee` y eliminación de la tabla heredada `user_credentials`.

20. `0020_migration_app_chief_role.sql`: Ampliación de `profiles.role` para la capa `app_chief` (Jefe de App), tabla `executive_company_watchlist` y tabla `executive_alerts` con Zero-Trust RLS.
21. `0021_migration_superadmin_role.sql`: Eliminación del rol `app_chief`, introducción de la pirámide definitiva (`employee`, `coordinator`, `admin` Amo de llaves y `superadmin` Admin Supremo), promoción de la cuenta maestra `desarrollo@brainupgrup.com` y ex-`app_chief` a `superadmin`, y actualización de funciones RLS (`is_superadmin`, `is_admin`, `is_coordinator`, `is_coordinator_or_admin`).