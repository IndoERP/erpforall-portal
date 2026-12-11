-- Run only in a fresh disposable database owned by the test administrator.
-- With -v check_callable_denied=true the final install must fail the privilege check.
\set ON_ERROR_STOP on
SELECT current_database() AS database \gset
\set reader careers_fixture_reader
\set company_id 7
CREATE ROLE careers_fixture_reader LOGIN;
CREATE SCHEMA private_fixture;
CREATE FUNCTION private_fixture.health() RETURNS integer
LANGUAGE sql SECURITY DEFINER AS 'SELECT 1';
GRANT EXECUTE ON FUNCTION private_fixture.health() TO PUBLIC;
CREATE TABLE res_company(id bigint PRIMARY KEY, name text, active boolean);
CREATE TABLE hr_department(id bigint PRIMARY KEY, company_id bigint, name text, active boolean);
CREATE TABLE hr_job(id bigint PRIMARY KEY, name jsonb, company_id bigint, department_id bigint,
    no_of_recruitment integer, active boolean, recruitment_open boolean, is_published boolean);
CREATE TABLE hr_applicant(id bigint PRIMARY KEY, email text);
INSERT INTO res_company VALUES (7,'Contoh',true),(8,'Lain',true);
INSERT INTO hr_department VALUES (1,7,'Analisis',true),(2,8,'Internal',true);
INSERT INTO hr_job VALUES
    (1,'{"id_ID":"Analis"}',7,1,2,true,true,true),
    (2,'{"en_US":"Assistant"}',7,2,1,true,true,true),
    (3,'{"en_US":"Other tenant"}',8,2,1,true,true,true),
    (4,'{"en_US":"Draft"}',7,1,1,true,true,false),
    (5,'{"en_US":"Closed"}',7,1,1,true,false,false),
    (6,'{"en_US":"Archived"}',7,1,1,false,true,true),
    (7,'{"en_US":"Filled"}',7,1,0,true,true,true);
\ir ../gateway/published-jobs.sql
\ir ../gateway/published-jobs.sql
SET ROLE careers_fixture_reader;
DO $$
BEGIN
    IF (SELECT array_agg(id ORDER BY id) FROM portal_careers.published_jobs) IS DISTINCT FROM ARRAY[1,2]::bigint[]
        OR (SELECT title FROM portal_careers.published_jobs WHERE id=2) <> 'Assistant'
        OR (SELECT department FROM portal_careers.published_jobs WHERE id=2) <> ''
        OR has_table_privilege(current_user,'portal_careers.published_jobs','INSERT,UPDATE,DELETE')
        OR has_any_column_privilege(current_user,'public.hr_job','SELECT')
        OR has_any_column_privilege(current_user,'public.hr_applicant','SELECT,INSERT,UPDATE')
    THEN RAISE EXCEPTION 'Unexpected public projection or privileges'; END IF;
END $$;
RESET ROLE;
UPDATE res_company SET active=false WHERE id=7;
SET ROLE careers_fixture_reader;
DO $$
BEGIN
    IF EXISTS (SELECT FROM portal_careers.published_jobs)
    THEN RAISE EXCEPTION 'Archived company remained visible'; END IF;
END $$;
\if :{?check_callable_denied}
    RESET ROLE;
    UPDATE res_company SET active=true WHERE id=7;
    GRANT USAGE ON SCHEMA private_fixture TO careers_fixture_reader;
    \ir ../gateway/published-jobs.sql
\endif
