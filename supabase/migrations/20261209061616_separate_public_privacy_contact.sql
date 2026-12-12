-- Separate internal staff support from public privacy contact.

alter table public.gym_settings
  add column privacy_contact text,
  add constraint gym_settings_privacy_contact_length
    check (char_length(privacy_contact) <= 120);

comment on column public.gym_settings.privacy_contact is
  'Public contact for privacy questions and personal data requests.';

create or replace function public.get_public_site(p_slug text)
returns jsonb
language plpgsql stable security definer
set search_path = public as $$
declare
  v_gym public.gyms;
  v_set public.gym_settings;
begin
  select * into v_gym
  from public.gyms
  where slug = lower(p_slug)
    and status = 'active';

  if not found then return null; end if;

  select * into v_set
  from public.gym_settings
  where gym_id = v_gym.id;

  return jsonb_build_object(
    'gym', jsonb_build_object(
      'id', v_gym.id,
      'name', v_gym.name,
      'slug', v_gym.slug
    ),

    'settings', jsonb_build_object(
      'tagline', v_set.tagline,
      'logo_path', v_set.logo_path,
      'primary_color', v_set.primary_color,
      'address', v_set.address,
      'city', v_set.city,
      'phone', v_set.phone,
      'email', v_set.email,
      'map_embed_url', v_set.map_embed_url,
      'whatsapp_number', v_set.whatsapp_number,
      'privacy_contact', v_set.privacy_contact
    ),

    'policies', jsonb_build_object(
      'privacy', v_set.privacy_policy_text,
      'terms', v_set.terms_text,
      'version', v_set.policy_version
    ),

    'content', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'section', c.section,
          'title', c.title,
          'body', c.body,
          'image_path', c.image_path
        ) order by c.sort_order, c.created_at
      )
      from public.website_content c
      where c.gym_id = v_gym.id
        and c.is_visible
    ), '[]'::jsonb),

    'plans', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'description', p.description,
          'duration_value', p.duration_value,
          'duration_unit', p.duration_unit,
          'price_paise', p.price_paise,
          'joining_fee_paise', p.joining_fee_paise
        ) order by p.sort_order, p.price_paise
      )
      from public.membership_plans p
      where p.gym_id = v_gym.id
        and p.is_active
        and p.show_on_website
    ), '[]'::jsonb)
  );
end $$;