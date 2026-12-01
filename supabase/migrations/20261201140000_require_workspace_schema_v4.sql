-- Reject writes from clients that predate workspace schema v4.
-- This prevents an older installed PWA from replacing the migrated workspace.
CREATE OR REPLACE FUNCTION public.sync_user_workspace(
  p_payload jsonb,
  p_expected_revision bigint
)
RETURNS TABLE(revision bigint, updated_at timestamp with time zone)
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_revision bigint;
  v_updated_at timestamptz;
  v_schema_version integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING errcode = '28000', message = 'authentication_required';
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'workspace_payload_must_be_object';
  END IF;

  IF jsonb_typeof(p_payload->'tenders') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'workspace_tenders_must_be_array';
  END IF;

  v_schema_version := CASE
    WHEN coalesce(p_payload->>'version', '') ~ '^[0-9]{1,9}$'
      THEN (p_payload->>'version')::integer
    ELSE 0
  END;

  IF v_schema_version < 4 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'workspace_schema_version_unsupported';
  END IF;

  IF p_expected_revision IS NULL OR p_expected_revision < 0 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_expected_revision';
  END IF;

  IF p_expected_revision = 0 THEN
    INSERT INTO public.user_workspaces(user_id, payload, revision, updated_at)
    VALUES (v_user_id, p_payload, 1, now())
    ON CONFLICT (user_id) DO NOTHING
    RETURNING user_workspaces.revision, user_workspaces.updated_at
      INTO v_revision, v_updated_at;

    IF found THEN
      RETURN QUERY SELECT v_revision, v_updated_at;
      RETURN;
    END IF;
  END IF;

  UPDATE public.user_workspaces AS workspace
     SET payload = p_payload,
         revision = workspace.revision + 1,
         updated_at = now()
   WHERE workspace.user_id = v_user_id
     AND workspace.revision = p_expected_revision
  RETURNING workspace.revision, workspace.updated_at
       INTO v_revision, v_updated_at;

  IF found THEN
    RETURN QUERY SELECT v_revision, v_updated_at;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_workspaces WHERE user_id = v_user_id) THEN
    RAISE EXCEPTION USING errcode = '40001', message = 'workspace_revision_conflict';
  END IF;

  RAISE EXCEPTION USING errcode = 'P0002', message = 'workspace_not_found';
END;
$function$;

-- Enforce the same minimum version for direct PostgREST table writes,
-- not only for clients that call the RPC.
CREATE OR REPLACE FUNCTION public.enforce_workspace_schema_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $trigger$
DECLARE
  v_schema_version integer;
  v_old_schema_version integer;
BEGIN
  IF NEW.payload IS NULL OR jsonb_typeof(NEW.payload) <> 'object' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'workspace_payload_must_be_object';
  END IF;

  IF jsonb_typeof(NEW.payload->'tenders') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'workspace_tenders_must_be_array';
  END IF;

  v_schema_version := CASE
    WHEN coalesce(NEW.payload->>'version', '') ~ '^[0-9]{1,9}$'
      THEN (NEW.payload->>'version')::integer
    ELSE 0
  END;

  IF v_schema_version < 4 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'workspace_schema_version_unsupported';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_old_schema_version := CASE
      WHEN coalesce(OLD.payload->>'version', '') ~ '^[0-9]{1,9}
END;
$trigger$;

DROP TRIGGER IF EXISTS enforce_user_workspace_schema_version ON public.user_workspaces;
CREATE TRIGGER enforce_user_workspace_schema_version
BEFORE INSERT OR UPDATE ON public.user_workspaces
FOR EACH ROW
EXECUTE FUNCTION public.enforce_workspace_schema_version();

        THEN (OLD.payload->>'version')::integer
      ELSE 0
    END;
    IF v_schema_version < v_old_schema_version THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'workspace_schema_downgrade_forbidden';
    END IF;
  END IF;

  RETURN NEW;
END;
$trigger$;

DROP TRIGGER IF EXISTS enforce_user_workspace_schema_version ON public.user_workspaces;
CREATE TRIGGER enforce_user_workspace_schema_version
BEFORE INSERT OR UPDATE ON public.user_workspaces
FOR EACH ROW
EXECUTE FUNCTION public.enforce_workspace_schema_version();
