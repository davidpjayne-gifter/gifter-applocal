-- Close the holes found in the 2026-11-29 live export.
-- Safe to run on the live database (18 profiles, no row rewrites).
-- Idempotent: policies are dropped and recreated, columns and indexes use
-- IF NOT EXISTS, and the grants can be repeated.
--
-- Does not add the missing foreign keys (seasons.list_id, gifts.season_id,
-- recipient_wrapups.list_id). An orphan row would make that ALTER fail, and
-- the row contents were not exported.

-- ---------------------------------------------------------------------------
-- profiles.name / profiles.email
-- The catalog export has neither column. Settings already selects both and
-- saves the name through the anon client (.update({ name })). Add them as
-- nullable text so that save has a column it is allowed to write. Existing
-- rows stay null; the screen already falls back to the auth email.
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS name text;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email text;

-- ---------------------------------------------------------------------------
-- Only the service role may write Pro, subscription, and Stripe columns.
-- Table-level UPDATE is revoked from anon and authenticated, then granted
-- back for name only. SELECT of the caller's own row is unchanged, so the
-- home and explore screens can still read is_pro. service_role keeps ALL,
-- which is what checkout, the webhook, billing sync, and /billing/success use.
-- INSERT is limited to id, email, and name. Billing columns keep their
-- defaults (is_pro false, tier free, Stripe columns null).
-- ---------------------------------------------------------------------------

REVOKE INSERT, UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

GRANT INSERT (id, email, name) ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE (name) ON TABLE public.profiles TO anon, authenticated;

-- Same row checks as today, with auth.uid() read once per statement.
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;

CREATE POLICY "profiles_insert_own" ON public.profiles
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_select_own" ON public.profiles
  AS PERMISSIVE FOR SELECT TO public
  USING ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  AS PERMISSIVE FOR UPDATE TO public
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- Drop the leftover anon dev-list policies. They let anyone with the anon
-- key read and change list bcea95cb-892c-45d7-971c-8fb9be5d5137.
-- The app never references that id.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "gift_lists_select_anon_dev_single" ON public.gift_lists;
DROP POLICY IF EXISTS "seasons_select_anon_dev_single" ON public.seasons;
DROP POLICY IF EXISTS "seasons_insert_anon_dev_single" ON public.seasons;
DROP POLICY IF EXISTS "seasons_update_anon_dev_single" ON public.seasons;
DROP POLICY IF EXISTS "gifts_select_anon_dev_single" ON public.gifts;
DROP POLICY IF EXISTS "gifts_insert_anon_dev_single" ON public.gifts;
DROP POLICY IF EXISTS "gifts_update_anon_dev_single" ON public.gifts;
DROP POLICY IF EXISTS "gifts_delete_anon_dev_single" ON public.gifts;

-- ---------------------------------------------------------------------------
-- One policy per action where owner_id and user_id policies overlapped.
-- Each new predicate is the OR of the policies it replaces. The app writes
-- gift_lists.owner_id and never reads gift_lists.user_id. gift_lists SELECT
-- stays owner_id only, so a caller who matches user_id but not owner_id still
-- cannot see that list row through RLS, same as today. The OR does not widen
-- gift_lists.
--
-- Seasons UPDATE had no user_id policy (only the anon dev one, dropped above),
-- so seasons_update_own stays owner_id only.
-- Gift and wrap-up writes keep the "season still open" check on the user_id
-- branch only. The owner_id branch still allows writes when a season is
-- wrapped, which is what the owner policies already allowed. Server writes
-- use the service role and bypass RLS.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "gift_lists_select_own" ON public.gift_lists;
DROP POLICY IF EXISTS "gift_lists_insert_own" ON public.gift_lists;
DROP POLICY IF EXISTS "gift_lists_update_own" ON public.gift_lists;
DROP POLICY IF EXISTS "gift_lists_delete_own" ON public.gift_lists;

CREATE POLICY "gift_lists_select_own" ON public.gift_lists
  AS PERMISSIVE FOR SELECT TO public
  USING ((SELECT auth.uid()) = owner_id);

CREATE POLICY "gift_lists_insert_own" ON public.gift_lists
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((SELECT auth.uid()) = owner_id);

CREATE POLICY "gift_lists_update_own" ON public.gift_lists
  AS PERMISSIVE FOR UPDATE TO public
  USING ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

CREATE POLICY "gift_lists_delete_own" ON public.gift_lists
  AS PERMISSIVE FOR DELETE TO public
  USING ((SELECT auth.uid()) = owner_id);

DROP POLICY IF EXISTS "read own seasons" ON public.seasons;
DROP POLICY IF EXISTS "insert own seasons" ON public.seasons;
DROP POLICY IF EXISTS "delete own seasons" ON public.seasons;
DROP POLICY IF EXISTS "seasons_select_own" ON public.seasons;
DROP POLICY IF EXISTS "seasons_select_own_list" ON public.seasons;
DROP POLICY IF EXISTS "seasons_insert_own" ON public.seasons;
DROP POLICY IF EXISTS "seasons_insert_own_list" ON public.seasons;
DROP POLICY IF EXISTS "seasons_update_own" ON public.seasons;
DROP POLICY IF EXISTS "seasons_delete_own" ON public.seasons;

CREATE POLICY "seasons_select_own" ON public.seasons
  AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS (
    SELECT 1 FROM public.gift_lists gl
    WHERE gl.id = seasons.list_id
      AND (
        gl.owner_id = (SELECT auth.uid())
        OR gl.user_id = (SELECT auth.uid())
      )
  )));

CREATE POLICY "seasons_insert_own" ON public.seasons
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS (
    SELECT 1 FROM public.gift_lists gl
    WHERE gl.id = seasons.list_id
      AND (
        gl.owner_id = (SELECT auth.uid())
        OR gl.user_id = (SELECT auth.uid())
      )
  )));

CREATE POLICY "seasons_update_own" ON public.seasons
  AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS (
    SELECT 1 FROM public.gift_lists gl
    WHERE gl.id = seasons.list_id
      AND gl.owner_id = (SELECT auth.uid())
  )))
  WITH CHECK ((EXISTS (
    SELECT 1 FROM public.gift_lists gl
    WHERE gl.id = seasons.list_id
      AND gl.owner_id = (SELECT auth.uid())
  )));

CREATE POLICY "seasons_delete_own" ON public.seasons
  AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS (
    SELECT 1 FROM public.gift_lists gl
    WHERE gl.id = seasons.list_id
      AND (
        gl.owner_id = (SELECT auth.uid())
        OR gl.user_id = (SELECT auth.uid())
      )
  )));

DROP POLICY IF EXISTS "select gifts for own lists" ON public.gifts;
DROP POLICY IF EXISTS "insert gifts when season open" ON public.gifts;
DROP POLICY IF EXISTS "update gifts when season open" ON public.gifts;
DROP POLICY IF EXISTS "delete gifts when season open" ON public.gifts;
DROP POLICY IF EXISTS "gifts_select_own" ON public.gifts;
DROP POLICY IF EXISTS "gifts_insert_own" ON public.gifts;
DROP POLICY IF EXISTS "gifts_update_own" ON public.gifts;
DROP POLICY IF EXISTS "gifts_delete_own" ON public.gifts;

CREATE POLICY "gifts_select_own" ON public.gifts
  AS PERMISSIVE FOR SELECT TO public
  USING ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = gifts.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND l.user_id = (SELECT auth.uid())
    )
  ));

CREATE POLICY "gifts_insert_own" ON public.gifts
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = gifts.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = (SELECT auth.uid())
    )
  ));

CREATE POLICY "gifts_update_own" ON public.gifts
  AS PERMISSIVE FOR UPDATE TO public
  USING ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = gifts.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = (SELECT auth.uid())
    )
  ))
  WITH CHECK ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = gifts.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = (SELECT auth.uid())
    )
  ));

CREATE POLICY "gifts_delete_own" ON public.gifts
  AS PERMISSIVE FOR DELETE TO public
  USING ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = gifts.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = gifts.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = (SELECT auth.uid())
    )
  ));

DROP POLICY IF EXISTS "rw_select_own" ON public.recipient_wrapups;
DROP POLICY IF EXISTS "rw_insert_when_season_open" ON public.recipient_wrapups;
DROP POLICY IF EXISTS "rw_update_when_season_open" ON public.recipient_wrapups;
DROP POLICY IF EXISTS "rw_delete_when_season_open" ON public.recipient_wrapups;
DROP POLICY IF EXISTS "wrapups_select_own" ON public.recipient_wrapups;
DROP POLICY IF EXISTS "wrapups_insert_own" ON public.recipient_wrapups;
DROP POLICY IF EXISTS "wrapups_update_own" ON public.recipient_wrapups;
DROP POLICY IF EXISTS "wrapups_delete_own" ON public.recipient_wrapups;

CREATE POLICY "wrapups_select_own" ON public.recipient_wrapups
  AS PERMISSIVE FOR SELECT TO public
  USING ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND l.user_id = (SELECT auth.uid())
    )
  ));

CREATE POLICY "wrapups_insert_own" ON public.recipient_wrapups
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = (SELECT auth.uid())
    )
  ));

CREATE POLICY "wrapups_update_own" ON public.recipient_wrapups
  AS PERMISSIVE FOR UPDATE TO public
  USING ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = (SELECT auth.uid())
    )
  ))
  WITH CHECK ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = (SELECT auth.uid())
    )
  ));

CREATE POLICY "wrapups_delete_own" ON public.recipient_wrapups
  AS PERMISSIVE FOR DELETE TO public
  USING ((
    EXISTS (
      SELECT 1 FROM public.gift_lists gl
      WHERE gl.id = recipient_wrapups.list_id
        AND gl.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.seasons s
      JOIN public.gift_lists l ON l.id = s.list_id
      WHERE s.id = recipient_wrapups.season_id
        AND s.is_wrapped_up = false
        AND l.user_id = (SELECT auth.uid())
    )
  ));

-- ---------------------------------------------------------------------------
-- handle_new_user is SECURITY DEFINER in public, so PostgREST would expose it.
-- search_path is empty and the body is schema-qualified. EXECUTE is revoked
-- from PUBLIC, anon, and authenticated. Trigger execution does not consult
-- that grant; signup still inserts the profile as the function owner.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;

  return new;
end;
$function$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;

-- Indexes the linter reported as missing on existing foreign keys.
-- Non-unique, so existing rows cannot fail the build. Tiny tables.
CREATE INDEX IF NOT EXISTS gift_lists_owner_id_idx ON public.gift_lists (owner_id);
CREATE INDEX IF NOT EXISTS gift_lists_user_id_idx ON public.gift_lists (user_id);
CREATE INDEX IF NOT EXISTS gifts_list_id_idx ON public.gifts (list_id);

NOTIFY pgrst, 'reload schema';
