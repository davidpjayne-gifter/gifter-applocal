-- GIFTer baseline of the live public schema as exported on 2026-11-29.
-- Project ref: ktytdcsnobuitlailuno (Postgres 17).
--
-- Baseline-only. If all nine live public tables already exist, this file
-- returns immediately and does not recreate policies, functions, or grants.
-- That makes it safe on the live database, which already has every object
-- below (and an empty supabase_migrations history).
--
-- A database with none of those tables gets this snapshot, including the
-- leftover anon dev-list policies. The later migration
-- 20261129_close_profile_and_rls_holes.sql removes those holes.
-- Do not delete public.profiles and re-run this file after that migration:
-- this snapshot would recreate the old policies.
--
-- Not in this snapshot, on purpose:
--   * public.user_devices — not in the live database.
--   * profiles.name and profiles.email — not in the catalog export. The app
--     already selects and updates them; the next migration adds them.
-- Extensions (pgcrypto, uuid-ossp, pg_graphql, supabase_vault) are
-- Supabase-managed and are not created here. gen_random_uuid() is built in.

DO $baseline$
DECLARE
  present integer;
BEGIN
  SELECT count(*) INTO present
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_name = ANY (ARRAY[
      'profiles',
      'gift_lists',
      'seasons',
      'gifts',
      'recipient_wrapups',
      'gift_shares',
      'gift_stats',
      'stripe_events',
      'billing_events'
    ]);

  IF present = 9 THEN
    RAISE NOTICE 'GIFTer baseline skipped: all nine public tables already exist.';
    RETURN;
  ELSIF present <> 0 THEN
    RAISE EXCEPTION
      'GIFTer baseline refused: found % of 9 expected public tables. Apply this file only to an empty public schema or to the live database that already has all nine.',
      present;
  END IF;

  CREATE FUNCTION public.handle_new_user()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  begin
    insert into public.profiles (id)
    values (new.id)
    on conflict (id) do nothing;

    return new;
  end;
  $function$;

  CREATE FUNCTION public.set_updated_at()
  RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public', 'pg_temp'
  AS $function$
  begin
    new.updated_at = now();
    return new;
  end;
  $function$;

  CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

  CREATE TABLE public.profiles (
    id uuid NOT NULL,
    tier text NOT NULL DEFAULT 'free'::text,
    created_at timestamp with time zone DEFAULT now(),
    is_pro boolean NOT NULL DEFAULT false,
    pro_expires_at timestamp with time zone,
    stripe_customer_id text,
    stripe_subscription_id text,
    subscription_status text,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    current_period_end timestamp with time zone,
    CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT profiles_pkey PRIMARY KEY (id)
  );

  CREATE TABLE public.gift_lists (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    name text NOT NULL DEFAULT 'My Gift List'::text,
    share_token uuid,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    user_id uuid,
    owner_id uuid NOT NULL,
    CONSTRAINT gift_lists_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT gift_lists_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id),
    CONSTRAINT gift_lists_pkey PRIMARY KEY (id),
    CONSTRAINT gift_lists_share_token_key UNIQUE (share_token)
  );

  CREATE TABLE public.seasons (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    list_id uuid NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    wrapped_up_at timestamp with time zone,
    budget numeric,
    is_wrapped_up boolean NOT NULL DEFAULT false,
    goal_date date,
    goal_date_set_at timestamp with time zone,
    CONSTRAINT seasons_pkey PRIMARY KEY (id)
  );

  CREATE TABLE public.gifts (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    recipient_name text NOT NULL,
    title text NOT NULL,
    cost numeric NOT NULL,
    tracking_number text,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    delivery_eta timestamp with time zone,
    shipping_status text DEFAULT 'unknown'::text,
    carrier text,
    list_id uuid NOT NULL,
    wrapped boolean NOT NULL DEFAULT false,
    season_id uuid,
    CONSTRAINT gifts_cost_positive CHECK (cost >= 0::numeric),
    CONSTRAINT gifts_list_id_fkey FOREIGN KEY (list_id) REFERENCES gift_lists(id),
    CONSTRAINT gifts_pkey PRIMARY KEY (id)
  );

  CREATE TABLE public.recipient_wrapups (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    season_id uuid NOT NULL,
    list_id uuid NOT NULL,
    recipient_key text NOT NULL,
    wrapped_up_at timestamp with time zone NOT NULL DEFAULT now(),
    gender text,
    age_range text,
    CONSTRAINT recipient_wrapups_season_id_fkey FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
    CONSTRAINT recipient_wrapups_pkey PRIMARY KEY (id),
    CONSTRAINT recipient_wrapups_season_id_list_id_recipient_key_key UNIQUE (season_id, list_id, recipient_key)
  );

  CREATE TABLE public.gift_shares (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    list_id uuid,
    recipient_key text,
    share_token text NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    scope text NOT NULL DEFAULT 'list'::text,
    season_id uuid,
    CONSTRAINT gift_shares_recipient_key_matches_scope CHECK (
      (scope = 'list'::text AND recipient_key IS NULL)
      OR (scope = 'recipient'::text AND recipient_key IS NOT NULL)
    ),
    CONSTRAINT gift_shares_list_id_fkey FOREIGN KEY (list_id) REFERENCES gift_lists(id) ON DELETE CASCADE,
    CONSTRAINT gift_shares_season_id_fkey FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
    CONSTRAINT gift_shares_pkey PRIMARY KEY (id),
    CONSTRAINT gift_shares_share_token_key UNIQUE (share_token)
  );

  CREATE TABLE public.gift_stats (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    title text NOT NULL,
    category text,
    price_bucket text,
    count integer NOT NULL DEFAULT 0,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT gift_stats_pkey PRIMARY KEY (id),
    CONSTRAINT gift_stats_unique_title_bucket UNIQUE (title, price_bucket)
  );

  CREATE FUNCTION public.increment_gift_stat(p_title text, p_category text, p_price_bucket text)
  RETURNS SETOF gift_stats
  LANGUAGE sql
  SET search_path TO 'public', 'pg_temp'
  AS $function$
    insert into public.gift_stats (title, category, price_bucket, count, updated_at)
    values (p_title, p_category, p_price_bucket, 1, now())
    on conflict (title, price_bucket)
    do update set
      count = public.gift_stats.count + 1,
      category = coalesce(excluded.category, public.gift_stats.category),
      updated_at = now()
    returning *;
  $function$;

  CREATE TABLE public.stripe_events (
    event_id text NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT stripe_events_pkey PRIMARY KEY (event_id)
  );

  CREATE TABLE public.billing_events (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    user_id uuid,
    event_type text NOT NULL,
    stripe_event_id text NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT billing_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL,
    CONSTRAINT billing_events_pkey PRIMARY KEY (id),
    CONSTRAINT billing_events_stripe_event_id_key UNIQUE (stripe_event_id)
  );

  CREATE INDEX billing_events_created_at_idx ON public.billing_events USING btree (created_at DESC);
  CREATE INDEX billing_events_user_id_idx ON public.billing_events USING btree (user_id);
  CREATE INDEX gift_shares_season_id_idx ON public.gift_shares USING btree (season_id);
  CREATE UNIQUE INDEX gift_shares_unique_list_per_season ON public.gift_shares USING btree (list_id, season_id) WHERE (scope = 'list'::text);
  CREATE UNIQUE INDEX gift_shares_unique_recipient_per_season ON public.gift_shares USING btree (list_id, season_id, recipient_key) WHERE (scope = 'recipient'::text);
  CREATE INDEX profiles_is_pro_idx ON public.profiles USING btree (is_pro);
  CREATE INDEX profiles_stripe_customer_id_idx ON public.profiles USING btree (stripe_customer_id);
  CREATE INDEX profiles_stripe_subscription_id_idx ON public.profiles USING btree (stripe_subscription_id);
  CREATE INDEX seasons_is_wrapped_up_idx ON public.seasons USING btree (is_wrapped_up);
  CREATE INDEX stripe_events_created_at_idx ON public.stripe_events USING btree (created_at);

  CREATE TRIGGER trg_profiles_set_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

  ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.gift_lists ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.gifts ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.recipient_wrapups ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.gift_shares ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.gift_stats ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.stripe_events ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;

  CREATE POLICY "profiles_insert_own" ON public.profiles
    AS PERMISSIVE FOR INSERT TO public
    WITH CHECK ((auth.uid() = id));

  CREATE POLICY "profiles_select_own" ON public.profiles
    AS PERMISSIVE FOR SELECT TO public
    USING ((auth.uid() = id));

  CREATE POLICY "profiles_update_own" ON public.profiles
    AS PERMISSIVE FOR UPDATE TO public
    USING ((auth.uid() = id))
    WITH CHECK ((auth.uid() = id));

  CREATE POLICY "gift_lists_delete_own" ON public.gift_lists
    AS PERMISSIVE FOR DELETE TO public
    USING ((auth.uid() = owner_id));

  CREATE POLICY "gift_lists_insert_own" ON public.gift_lists
    AS PERMISSIVE FOR INSERT TO public
    WITH CHECK ((auth.uid() = owner_id));

  CREATE POLICY "gift_lists_select_anon_dev_single" ON public.gift_lists
    AS PERMISSIVE FOR SELECT TO anon
    USING ((id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid));

  CREATE POLICY "gift_lists_select_own" ON public.gift_lists
    AS PERMISSIVE FOR SELECT TO public
    USING ((auth.uid() = owner_id));

  CREATE POLICY "gift_lists_update_own" ON public.gift_lists
    AS PERMISSIVE FOR UPDATE TO public
    USING ((auth.uid() = owner_id))
    WITH CHECK ((auth.uid() = owner_id));

  CREATE POLICY "delete own seasons" ON public.seasons
    AS PERMISSIVE FOR DELETE TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists l
      WHERE l.id = seasons.list_id AND l.user_id = auth.uid()
    )));

  CREATE POLICY "insert own seasons" ON public.seasons
    AS PERMISSIVE FOR INSERT TO public
    WITH CHECK ((EXISTS (
      SELECT 1 FROM gift_lists l
      WHERE l.id = seasons.list_id AND l.user_id = auth.uid()
    )));

  CREATE POLICY "read own seasons" ON public.seasons
    AS PERMISSIVE FOR SELECT TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists l
      WHERE l.id = seasons.list_id AND l.user_id = auth.uid()
    )));

  CREATE POLICY "seasons_delete_own" ON public.seasons
    AS PERMISSIVE FOR DELETE TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = seasons.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "seasons_insert_anon_dev_single" ON public.seasons
    AS PERMISSIVE FOR INSERT TO anon
    WITH CHECK ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid));

  CREATE POLICY "seasons_insert_own" ON public.seasons
    AS PERMISSIVE FOR INSERT TO public
    WITH CHECK ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = seasons.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "seasons_insert_own_list" ON public.seasons
    AS PERMISSIVE FOR INSERT TO authenticated
    WITH CHECK ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = seasons.list_id AND gl.user_id = auth.uid()
    )));

  CREATE POLICY "seasons_select_anon_dev_single" ON public.seasons
    AS PERMISSIVE FOR SELECT TO anon
    USING ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid));

  CREATE POLICY "seasons_select_own" ON public.seasons
    AS PERMISSIVE FOR SELECT TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = seasons.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "seasons_select_own_list" ON public.seasons
    AS PERMISSIVE FOR SELECT TO authenticated
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = seasons.list_id AND gl.user_id = auth.uid()
    )));

  CREATE POLICY "seasons_update_anon_dev_single" ON public.seasons
    AS PERMISSIVE FOR UPDATE TO anon
    USING ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid))
    WITH CHECK ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid));

  CREATE POLICY "seasons_update_own" ON public.seasons
    AS PERMISSIVE FOR UPDATE TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = seasons.list_id AND gl.owner_id = auth.uid()
    )))
    WITH CHECK ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = seasons.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "delete gifts when season open" ON public.gifts
    AS PERMISSIVE FOR DELETE TO public
    USING ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = auth.uid()
    )));

  CREATE POLICY "gifts_delete_anon_dev_single" ON public.gifts
    AS PERMISSIVE FOR DELETE TO anon
    USING ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid));

  CREATE POLICY "gifts_delete_own" ON public.gifts
    AS PERMISSIVE FOR DELETE TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = gifts.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "gifts_insert_anon_dev_single" ON public.gifts
    AS PERMISSIVE FOR INSERT TO anon
    WITH CHECK ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid));

  CREATE POLICY "gifts_insert_own" ON public.gifts
    AS PERMISSIVE FOR INSERT TO public
    WITH CHECK ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = gifts.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "gifts_select_anon_dev_single" ON public.gifts
    AS PERMISSIVE FOR SELECT TO anon
    USING ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid));

  CREATE POLICY "gifts_select_own" ON public.gifts
    AS PERMISSIVE FOR SELECT TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = gifts.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "gifts_update_anon_dev_single" ON public.gifts
    AS PERMISSIVE FOR UPDATE TO anon
    USING ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid))
    WITH CHECK ((list_id = 'bcea95cb-892c-45d7-971c-8fb9be5d5137'::uuid));

  CREATE POLICY "gifts_update_own" ON public.gifts
    AS PERMISSIVE FOR UPDATE TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = gifts.list_id AND gl.owner_id = auth.uid()
    )))
    WITH CHECK ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = gifts.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "insert gifts when season open" ON public.gifts
    AS PERMISSIVE FOR INSERT TO public
    WITH CHECK ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = auth.uid()
    )));

  CREATE POLICY "select gifts for own lists" ON public.gifts
    AS PERMISSIVE FOR SELECT TO public
    USING ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND l.user_id = auth.uid()
    )));

  CREATE POLICY "update gifts when season open" ON public.gifts
    AS PERMISSIVE FOR UPDATE TO public
    USING ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = auth.uid()
    )));

  CREATE POLICY "rw_delete_when_season_open" ON public.recipient_wrapups
    AS PERMISSIVE FOR DELETE TO public
    USING ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = auth.uid()
    )));

  CREATE POLICY "rw_insert_when_season_open" ON public.recipient_wrapups
    AS PERMISSIVE FOR INSERT TO public
    WITH CHECK ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = auth.uid()
    )));

  CREATE POLICY "rw_select_own" ON public.recipient_wrapups
    AS PERMISSIVE FOR SELECT TO public
    USING ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND l.user_id = auth.uid()
    )));

  CREATE POLICY "rw_update_when_season_open" ON public.recipient_wrapups
    AS PERMISSIVE FOR UPDATE TO public
    USING ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = auth.uid()
    )))
    WITH CHECK ((EXISTS (
      SELECT 1
      FROM seasons s
      JOIN gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = auth.uid()
    )));

  CREATE POLICY "wrapups_delete_own" ON public.recipient_wrapups
    AS PERMISSIVE FOR DELETE TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "wrapups_insert_own" ON public.recipient_wrapups
    AS PERMISSIVE FOR INSERT TO public
    WITH CHECK ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "wrapups_select_own" ON public.recipient_wrapups
    AS PERMISSIVE FOR SELECT TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "wrapups_update_own" ON public.recipient_wrapups
    AS PERMISSIVE FOR UPDATE TO public
    USING ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id AND gl.owner_id = auth.uid()
    )))
    WITH CHECK ((EXISTS (
      SELECT 1 FROM gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id AND gl.owner_id = auth.uid()
    )));

  CREATE POLICY "deny_all" ON public.gift_shares
    AS PERMISSIVE FOR ALL TO public
    USING (false)
    WITH CHECK (false);

  CREATE POLICY "deny_all" ON public.gift_stats
    AS PERMISSIVE FOR ALL TO public
    USING (false)
    WITH CHECK (false);

  CREATE POLICY "deny_all" ON public.stripe_events
    AS PERMISSIVE FOR ALL TO public
    USING (false)
    WITH CHECK (false);

  CREATE POLICY "deny_all" ON public.billing_events
    AS PERMISSIVE FOR ALL TO public
    USING (false)
    WITH CHECK (false);

  GRANT ALL ON TABLE public.profiles TO anon, authenticated, service_role;
  GRANT ALL ON TABLE public.gift_lists TO anon, authenticated, service_role;
  GRANT ALL ON TABLE public.seasons TO anon, authenticated, service_role;
  GRANT ALL ON TABLE public.gifts TO anon, authenticated, service_role;
  GRANT ALL ON TABLE public.recipient_wrapups TO anon, authenticated, service_role;
  GRANT ALL ON TABLE public.gift_shares TO service_role;
  GRANT ALL ON TABLE public.gift_stats TO service_role;
  GRANT ALL ON TABLE public.stripe_events TO service_role;
  GRANT ALL ON TABLE public.billing_events TO service_role;

  GRANT EXECUTE ON FUNCTION public.handle_new_user() TO PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION public.increment_gift_stat(p_title text, p_category text, p_price_bucket text) TO PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION public.set_updated_at() TO PUBLIC, anon, authenticated, service_role;
END
$baseline$;
