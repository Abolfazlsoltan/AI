create table if not exists public.nava_auth_handoffs (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists nava_auth_handoffs_expiry_idx on public.nava_auth_handoffs (expires_at) where consumed_at is null;
alter table public.nava_auth_handoffs enable row level security;
revoke all on public.nava_auth_handoffs from public, anon, authenticated;
grant all on public.nava_auth_handoffs to service_role;
create or replace function public.nava_consume_auth_handoff(p_token_hash text)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare v_user_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then raise exception 'service_role required'; end if;
  update public.nava_auth_handoffs set consumed_at = now()
   where token_hash = p_token_hash and consumed_at is null and expires_at > now()
   returning user_id into v_user_id;
  return v_user_id;
end;
$function$;
revoke all on function public.nava_consume_auth_handoff(text) from public, anon, authenticated;
grant execute on function public.nava_consume_auth_handoff(text) to service_role;
