-- Lets an administrator permanently delete a non-admin account.
-- The owner asked for a full delete: the person's login, profile, business,
-- application, their own parcels and every delivery record that names them
-- are removed in one transaction. Administrators cannot be deleted here,
-- which also stops an administrator from deleting their own account.

CREATE OR REPLACE FUNCTION private.admin_delete_user(target_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor UUID; target public.users; doomed UUID[];
BEGIN
  SELECT id INTO actor FROM public.users WHERE auth_user_id=(SELECT auth.uid())
    AND is_active AND role='ADMIN';
  IF actor IS NULL OR NOT private.is_current_session_active() THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO target FROM public.users WHERE id=target_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found' USING ERRCODE='P0002'; END IF;
  IF target.id=actor THEN RAISE EXCEPTION 'You cannot delete your own account' USING ERRCODE='23514'; END IF;
  IF target.role='ADMIN' THEN RAISE EXCEPTION 'Administrator accounts cannot be deleted' USING ERRCODE='23514'; END IF;

  -- Parcels the person owns as a customer or through their business.
  SELECT coalesce(array_agg(p.id),'{}') INTO doomed FROM public.parcels p
    WHERE p.customer_id=target.id OR p.merchant_id IN (SELECT m.id FROM public.merchants m WHERE m.user_id=target.id);
  DELETE FROM public.notifications WHERE parcel_id=ANY(doomed);
  DELETE FROM public.webhook_delivery_attempts WHERE parcel_id=ANY(doomed);
  DELETE FROM public.parcel_event_outbox WHERE parcel_id=ANY(doomed);
  -- History, proofs, assignments and exceptions on these parcels cascade.
  DELETE FROM public.parcels WHERE id=ANY(doomed);

  -- Records on other people's parcels that name this person.
  DELETE FROM public.courier_assignments WHERE courier_id=target.id OR dispatcher_id=target.id;
  DELETE FROM public.courier_delivery_proofs WHERE courier_id=target.id;
  DELETE FROM public.parcel_status_history WHERE courier_id=target.id;
  DELETE FROM public.parcel_exceptions WHERE raised_by_id=target.id OR resolved_by_id=target.id;
  DELETE FROM public.support_audit_logs WHERE changed_by_id=target.id;
  DELETE FROM public.mock_sms_messages WHERE user_id=target.id;

  -- The business row (its API keys and webhooks cascade), then the profile;
  -- notifications, preferences and tokens cascade from the profile.
  DELETE FROM public.merchants WHERE user_id=target.id;
  DELETE FROM public.account_applications WHERE auth_user_id=target.auth_user_id;
  DELETE FROM public.users WHERE id=target.id;
  -- Removing the Auth user also ends every session and Google link it had.
  IF target.auth_user_id IS NOT NULL THEN
    DELETE FROM auth.sessions WHERE user_id=target.auth_user_id;
    DELETE FROM auth.users WHERE id=target.auth_user_id;
  END IF;
  RETURN jsonb_build_object('id',target.id,'email',target.email,'parcels',cardinality(doomed));
END;
$$;
REVOKE ALL ON FUNCTION private.admin_delete_user(UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.admin_delete_user(UUID) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_delete_user(target_id UUID)
RETURNS JSONB LANGUAGE SQL SECURITY INVOKER SET search_path='' AS $$
  SELECT private.admin_delete_user(target_id);
$$;
REVOKE ALL ON FUNCTION public.admin_delete_user(UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(UUID) TO authenticated;
