-- Courier and business applicants get a users row as soon as they register,
-- but they must not appear in the admin user directory until an administrator
-- approves their application. Pending and rejected applicants are listed only
-- in the applications queue.
CREATE OR REPLACE FUNCTION private.admin_user_directory_search(page_number integer DEFAULT 1, role_filter text DEFAULT NULL, search_text text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF NOT private.is_current_session_active() OR NOT EXISTS (
    SELECT 1 FROM public.users WHERE auth_user_id=(SELECT auth.uid()) AND is_active AND role='ADMIN'
  ) THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
  IF page_number IS NULL OR page_number NOT BETWEEN 1 AND 10000 OR
    (role_filter IS NOT NULL AND role_filter NOT IN ('CUSTOMER','COURIER','MERCHANT','DISPATCHER','ADMIN'))
    THEN RAISE EXCEPTION 'Invalid directory filter' USING ERRCODE='22023'; END IF;
  WITH visible AS (
    SELECT u.id,u.full_name,u.email,u.phone,u.role,u.is_active,u.created_at FROM public.users u
    WHERE NOT EXISTS (SELECT 1 FROM public.account_applications a
      WHERE a.auth_user_id=u.auth_user_id AND a.status<>'APPROVED')
  ), matched AS (
    SELECT * FROM visible
    WHERE (role_filter IS NULL OR role::text=role_filter) AND (search_text IS NULL OR full_name ILIKE '%'||search_text||'%' OR email ILIKE '%'||search_text||'%' OR phone ILIKE '%'||search_text||'%')
  )
  SELECT jsonb_build_object(
    'users', coalesce((SELECT jsonb_agg(row_to_json(m)) FROM (
      SELECT * FROM matched ORDER BY created_at DESC,id LIMIT 50 OFFSET (page_number-1)*50
    ) m),'[]'::jsonb),
    'total',(SELECT count(*) FROM matched),
    'page',page_number,
    'summary',jsonb_build_object(
      'accounts',(SELECT count(*) FROM visible), 'customers',(SELECT count(*) FROM visible WHERE role='CUSTOMER'), 'dispatchers',(SELECT count(*) FROM visible WHERE role='DISPATCHER'),
      'couriers',(SELECT count(*) FROM visible WHERE role='COURIER'),
      'businesses',(SELECT count(*) FROM visible WHERE role='MERCHANT'),
      'pending',(SELECT count(*) FROM public.account_applications WHERE status='PENDING')
    )
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION private.admin_user_directory_search(integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.admin_user_directory_search(integer,text,text) TO authenticated;
