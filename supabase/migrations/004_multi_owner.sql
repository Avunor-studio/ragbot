-- Multi-owner support: promote dreadfulldiaries@gmail.com to owner alongside sreesaisharaan50@gmail.com

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text := 'student';
begin
  if lower(coalesce(new.email, '')) in (
    'sreesaisharaan50@gmail.com',
    'dreadfulldiaries@gmail.com'
  ) then
    assigned_role := 'owner';
  end if;

  insert into public.profiles (id, email, full_name, student_id, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'student_id', ''),
    assigned_role
  )
  on conflict (id) do update
    set email = excluded.email,
        role = case
          when lower(excluded.email) in (
            'sreesaisharaan50@gmail.com',
            'dreadfulldiaries@gmail.com'
          ) then 'owner'
          else public.profiles.role
        end;

  return new;
end;
$$;

-- Promote existing account in public.profiles
update public.profiles
set role = 'owner'
where lower(email) in (
  'sreesaisharaan50@gmail.com',
  'dreadfulldiaries@gmail.com'
);
