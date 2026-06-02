-- Update the auth trigger to capture display_name from user metadata on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'display_name'
  );

  insert into public.streaks (user_id)
  values (new.id);

  insert into public.reputation (user_id)
  values (new.id);

  return new;
end;
$$;
