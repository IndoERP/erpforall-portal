-- Run with psql -X -v ON_ERROR_STOP=1 -v database=... -v reader=... -v company_id=...
-- on the named target. The deployment operator provisions a dedicated local peer login.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SELECT current_database() = :'database'
    AND EXISTS (SELECT FROM public.res_company WHERE id = :'company_id'::bigint AND active)
    AND EXISTS (SELECT FROM pg_roles
                WHERE rolname = :'reader' AND rolcanlogin AND NOT rolsuper
                  AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT rolbypassrls)
    AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = to_regrole(:'reader'))
    AND NOT has_database_privilege(:'reader', current_database(), 'CREATE')
    AND NOT EXISTS (
        SELECT FROM pg_namespace n
        WHERE left(n.nspname,3) <> 'pg_' AND n.nspname <> 'information_schema'
          AND has_schema_privilege(:'reader', n.oid, 'CREATE')
    )
    AND NOT EXISTS (
        SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE left(n.nspname,3) <> 'pg_' AND n.nspname <> 'information_schema'
          AND c.relkind IN ('r','p','v','m','f')
          AND (n.nspname,c.relname) <> ('portal_careers','published_jobs')
          AND (has_any_column_privilege(:'reader',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
               OR has_table_privilege(:'reader',c.oid,'DELETE,TRUNCATE,TRIGGER'))
    )
    AND NOT EXISTS (
        SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE left(n.nspname,3) <> 'pg_' AND n.nspname <> 'information_schema'
          -- The grant below also makes existing functions in the projection schema reachable.
          AND (n.nspname = 'portal_careers' OR has_schema_privilege(:'reader', n.oid, 'USAGE'))
          AND p.prosecdef AND has_function_privilege(:'reader',p.oid,'EXECUTE')
    ) AS prerequisites \gset
\if :prerequisites
\else
    \echo 'Refusing target database, company or reader privileges.'
    SELECT 1 / 0;
\endif

CREATE SCHEMA IF NOT EXISTS portal_careers;
REVOKE ALL ON SCHEMA portal_careers FROM PUBLIC;
CREATE OR REPLACE VIEW portal_careers.published_jobs WITH (security_barrier = true) AS
SELECT j.id, j.company_id,
       COALESCE(NULLIF(j.name->>'id_ID',''), j.name->>'en_US') AS title,
       c.name AS company, COALESCE(d.name, '') AS department, j.no_of_recruitment AS openings
FROM public.hr_job j
JOIN public.res_company c ON c.id = j.company_id AND c.active
LEFT JOIN public.hr_department d ON d.id = j.department_id AND d.active
                                 AND (d.company_id IS NULL OR d.company_id = j.company_id)
WHERE j.active AND j.recruitment_open AND j.is_published AND j.no_of_recruitment > 0
  AND j.company_id = :'company_id'::bigint
  AND COALESCE(NULLIF(j.name->>'id_ID',''), NULLIF(j.name->>'en_US','')) IS NOT NULL;
REVOKE ALL ON portal_careers.published_jobs FROM PUBLIC;
GRANT USAGE ON SCHEMA portal_careers TO :"reader";
GRANT SELECT ON portal_careers.published_jobs TO :"reader";

-- A repeat deployment must not silently accept another grantee or a writable projection.
SELECT NOT EXISTS (
    SELECT FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) acl
    WHERE c.oid = 'portal_careers.published_jobs'::regclass AND acl.grantee <> c.relowner
      AND (acl.grantee <> to_regrole(:'reader') OR acl.privilege_type <> 'SELECT' OR acl.is_grantable)
) AND NOT EXISTS (
    SELECT FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) acl
    WHERE n.nspname = 'portal_careers' AND acl.grantee <> n.nspowner
      AND (acl.grantee <> to_regrole(:'reader') OR acl.privilege_type <> 'USAGE' OR acl.is_grantable)
) AS narrow \gset
\if :narrow
    COMMIT;
\else
    \echo 'Unexpected careers projection privileges.'
    SELECT 1 / 0;
\endif
