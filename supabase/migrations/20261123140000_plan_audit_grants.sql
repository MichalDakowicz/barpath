revoke insert on public.plan_audit from authenticated;
grant insert (user_id, plan_id, action, before, after) on public.plan_audit to authenticated;
