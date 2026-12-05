-- Courier and business applications are now reviewed by administrators only.
-- Applicants no longer confirm their email first, so the approval is the
-- single gate before an operational role is granted. Dispatchers keep no
-- access to applications.

DROP POLICY IF EXISTS account_applications_read ON public.account_applications;
CREATE POLICY account_applications_read ON public.account_applications FOR SELECT TO authenticated
  USING ((SELECT private.is_current_session_active()) AND (
    auth_user_id=(SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.users u
      WHERE u.auth_user_id=(SELECT auth.uid()) AND u.is_active AND u.role='ADMIN')
  ));

CREATE OR REPLACE FUNCTION private.review_account_application(application_id UUID,decision TEXT,review_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; application public.account_applications; profile public.users;
BEGIN
  SELECT id INTO actor FROM public.users WHERE auth_user_id=(SELECT auth.uid())
    AND is_active AND role='ADMIN';
  IF actor IS NULL OR NOT private.is_current_session_active() THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501';
  END IF;
  IF decision NOT IN ('APPROVED','REJECTED') OR decision IS NULL
    OR length(btrim(coalesce(review_note,''))) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'Invalid review' USING ERRCODE='23514';
  END IF;
  SELECT * INTO application FROM public.account_applications WHERE id=application_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found' USING ERRCODE='P0002'; END IF;
  IF application.status<>'PENDING' THEN RAISE EXCEPTION 'Already reviewed' USING ERRCODE='23514'; END IF;
  SELECT * INTO profile FROM public.users WHERE auth_user_id=application.auth_user_id FOR UPDATE;
  IF NOT FOUND OR NOT profile.is_active OR profile.role<>'CUSTOMER' OR profile.id=actor THEN
    RAISE EXCEPTION 'Account is not eligible' USING ERRCODE='23514';
  END IF;
  IF decision='APPROVED' THEN
    IF application.requested_role='MERCHANT' THEN
      IF length(btrim(coalesce(application.details->>'companyName',''))) NOT BETWEEN 2 AND 255
        OR length(btrim(coalesce(application.details->>'registrationNumber',''))) NOT BETWEEN 2 AND 100
        OR EXISTS (SELECT 1 FROM public.merchants WHERE user_id=profile.id) THEN
        RAISE EXCEPTION 'Business details require review' USING ERRCODE='23514';
      END IF;
      INSERT INTO public.merchants(id,user_id,company_name,registration_number,approval_status)
        VALUES (gen_random_uuid(),profile.id,application.details->>'companyName',application.details->>'registrationNumber','APPROVED');
    END IF;
    UPDATE public.users SET role=application.requested_role::public.user_role,
      phone=application.details->>'phone',updated_at=now() WHERE id=profile.id;
  END IF;
  UPDATE public.account_applications SET status=decision,review_note=btrim(review_account_application.review_note),
    reviewed_by=actor,reviewed_at=now() WHERE id=application.id;
  RETURN jsonb_build_object('id',application.id,'status',decision);
END;
$$;
REVOKE ALL ON FUNCTION private.review_account_application(UUID,TEXT,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.review_account_application(UUID,TEXT,TEXT) TO authenticated;
