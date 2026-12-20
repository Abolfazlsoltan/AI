create table public.nava_bootstrap_tokens (
 name text primary key,
 token_hash text not null,
 created_at timestamptz not null default now()
);
alter table public.nava_bootstrap_tokens enable row level security;
insert into public.nava_bootstrap_tokens(name,token_hash)
values('first_admin','4991793a2b172c3702e7021a90b647d08a68791ed4f5a3d89d2c5cd5187a6fd2');
create or replace function public.nava_claim_first_admin(p_user uuid,p_email text,p_token text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_hash text;
begin
 if auth.role()<>'service_role' then raise exception 'service_role required'; end if;
 select token_hash into v_hash from public.nava_bootstrap_tokens where name='first_admin' for update;
 if v_hash is null or v_hash<>encode(extensions.digest(convert_to(coalesce(p_token,''),'UTF8'),'sha256'),'hex') then return false; end if;
 if exists(select 1 from public.nava_admins) then return false; end if;
 insert into public.nava_admins(user_id,email) values(p_user,p_email);
 delete from public.nava_bootstrap_tokens where name='first_admin';
 insert into public.nava_admin_audit(actor_id,action,target,metadata) values(p_user,'bootstrap',null,'{}'::jsonb);
 return true;
end; $$;
revoke all on function public.nava_claim_first_admin(uuid,text,text) from public,anon,authenticated;
grant execute on function public.nava_claim_first_admin(uuid,text,text) to service_role;
