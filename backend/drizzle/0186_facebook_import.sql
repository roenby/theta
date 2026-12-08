-- ===========================================================================
-- MOVING A FACEBOOK GROUP, ONE MEMBER AT A TIME — the `facebook_import` group experiment
-- ===========================================================================
--
-- Each member reads their OWN Facebook export in the browser and sends only
-- their own posts and comments, with their photos and videos already uploaded
-- (src/experiments/facebook-import/README.md). Their posts and their comments
-- on their own posts become ordinary `posts` rows at once, with the date they
-- had on Facebook, and `posts.fb_import_id` says which import brought them, so
-- undo deletes exactly those.
--
-- A comment on SOMEBODY ELSE'S post waits in `fb_import_waiting`, readable by
-- its author alone, with a code for that person instead of their name. Nobody
-- is asked anything: it is placed automatically once that person has moved
-- and allows replies under their posts, unless two movers share the code, or
-- the place is unclear and its author did not allow guesses.
--
-- Everything is expand-only: four new tables and one nullable column.

CREATE TABLE "fb_import_keys" (
	"group_id" bigint PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fb_import_settings" (
	"group_id" bigint PRIMARY KEY NOT NULL,
	"since" date,
	"closed_at" timestamp with time zone,
	"deadline" date,
	"cancelled_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fb_import_waiting" (
	"id" bigint PRIMARY KEY DEFAULT gen_public_id('fb_import_waiting'::regclass) NOT NULL,
	"import_id" bigint NOT NULL,
	"group_id" bigint NOT NULL,
	"author_id" bigint NOT NULL,
	"person_code" text NOT NULL,
	"on_kind" text NOT NULL,
	"body_raw" text NOT NULL,
	"body_html" text NOT NULL,
	"body_blocks" jsonb,
	"media" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"original_at" timestamp with time zone NOT NULL,
	"placed_post_id" bigint,
	"confidence" text,
	"outcome" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fb_import_waiting_on_kind_check" CHECK ("fb_import_waiting"."on_kind" IN ('post', 'comment')),
	CONSTRAINT "fb_import_waiting_confidence_check" CHECK ("fb_import_waiting"."confidence" IS NULL OR "fb_import_waiting"."confidence" IN ('matched', 'guess')),
	CONSTRAINT "fb_import_waiting_outcome_check" CHECK ("fb_import_waiting"."outcome" IS NULL OR "fb_import_waiting"."outcome" IN ('nofit', 'uncertain'))
);
--> statement-breakpoint
CREATE TABLE "fb_imports" (
	"id" bigint PRIMARY KEY DEFAULT gen_public_id('fb_imports'::regclass) NOT NULL,
	"group_id" bigint NOT NULL,
	"user_id" bigint NOT NULL,
	"author_code" text NOT NULL,
	"former_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"accept_replies" boolean DEFAULT true NOT NULL,
	"place_uncertain" boolean DEFAULT false NOT NULL,
	"since" date,
	"post_count" integer DEFAULT 0 NOT NULL,
	"comment_count" integer DEFAULT 0 NOT NULL,
	"waiting_count" integer DEFAULT 0 NOT NULL,
	"media_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "fb_import_id" bigint;--> statement-breakpoint
ALTER TABLE "fb_import_keys" ADD CONSTRAINT "fb_import_keys_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fb_import_settings" ADD CONSTRAINT "fb_import_settings_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fb_import_waiting" ADD CONSTRAINT "fb_import_waiting_import_id_fb_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."fb_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fb_import_waiting" ADD CONSTRAINT "fb_import_waiting_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fb_import_waiting" ADD CONSTRAINT "fb_import_waiting_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fb_import_waiting" ADD CONSTRAINT "fb_import_waiting_placed_post_id_posts_id_fk" FOREIGN KEY ("placed_post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fb_imports" ADD CONSTRAINT "fb_imports_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fb_imports" ADD CONSTRAINT "fb_imports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fb_import_waiting_open_idx" ON "fb_import_waiting" USING btree ("group_id","person_code") WHERE "fb_import_waiting"."placed_post_id" IS NULL;--> statement-breakpoint
CREATE INDEX "fb_import_waiting_import_id_idx" ON "fb_import_waiting" USING btree ("import_id");--> statement-breakpoint
CREATE INDEX "fb_import_waiting_placed_post_id_idx" ON "fb_import_waiting" USING btree ("placed_post_id") WHERE "fb_import_waiting"."placed_post_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "fb_imports_group_id_user_id_key" ON "fb_imports" USING btree ("group_id","user_id");--> statement-breakpoint
CREATE INDEX "fb_imports_group_id_author_code_idx" ON "fb_imports" USING btree ("group_id","author_code");--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_fb_import_id_fb_imports_id_fk" FOREIGN KEY ("fb_import_id") REFERENCES "public"."fb_imports"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON fb_imports, fb_import_waiting TO theta_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON fb_import_settings TO theta_app;--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
-- An import, and the comments it left waiting, are their member's own. Nobody
-- else — not the group's admins either — reads a waiting comment: it is a
-- reply its author has not been able to publish yet.
ALTER TABLE fb_imports ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE fb_imports FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY fb_imports_own ON fb_imports FOR ALL
  USING (user_id = app_current_user_id() OR app_is_platform_admin())
  WITH CHECK (user_id = app_current_user_id() AND app_is_active_member(group_id));--> statement-breakpoint

ALTER TABLE fb_import_waiting ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE fb_import_waiting FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY fb_import_waiting_own ON fb_import_waiting FOR ALL
  USING (author_id = app_current_user_id())
  WITH CHECK (author_id = app_current_user_id() AND app_is_active_member(group_id));--> statement-breakpoint

-- The group's limit: every member reads it, only its admins set it.
ALTER TABLE fb_import_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE fb_import_settings FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY fb_import_settings_read ON fb_import_settings FOR SELECT
  USING (app_is_active_member(group_id) OR app_is_group_admin(group_id) OR app_is_platform_admin());--> statement-breakpoint
CREATE POLICY fb_import_settings_write ON fb_import_settings FOR INSERT
  WITH CHECK (app_is_group_admin(group_id));--> statement-breakpoint
CREATE POLICY fb_import_settings_update ON fb_import_settings FOR UPDATE
  USING (app_is_group_admin(group_id)) WITH CHECK (app_is_group_admin(group_id));--> statement-breakpoint

-- No grant at all: the key is read through `app_fb_import_key` only.
ALTER TABLE fb_import_keys ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE fb_import_keys FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- The group's key: what turns a name into a code, in the member's browser.
-- ---------------------------------------------------------------------------
-- Active members only, made on first use. Not a password — any member holding
-- it can test a name against a code — but it keeps codes useless outside the
-- group, and different in every group.
CREATE OR REPLACE FUNCTION app_fb_import_key(p_group_id bigint) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
DECLARE
  k text;
BEGIN
  IF NOT app_is_active_member(p_group_id) THEN
    RETURN NULL;
  END IF;
  INSERT INTO fb_import_keys (group_id, key)
  VALUES (p_group_id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
  ON CONFLICT (group_id) DO NOTHING;
  SELECT f.key INTO k FROM fb_import_keys f WHERE f.group_id = p_group_id;
  RETURN k;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_fb_import_key(bigint) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_fb_import_key(bigint) TO theta_app;--> statement-breakpoint

-- The words of five letters or more in a body, lower-cased: what two texts
-- share, when choosing between posts written in the same week.
CREATE OR REPLACE FUNCTION app_fb_import_words(p_text text) RETURNS text[]
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path = public, pg_temp
AS $$
  SELECT coalesce(array_agg(DISTINCT w), '{}')
    FROM regexp_split_to_table(lower(coalesce(p_text, '')), '[^[:alnum:]æøåäöü]+') AS w
   WHERE length(w) >= 5
$$;--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Where the viewer's own waiting comments stand, per code.
-- ---------------------------------------------------------------------------
--   absent     nobody with that code has moved into the group
--   collision  two or more who moved share the code: nothing is placed
--   optout     they moved, and do not want replies placed under their posts
--   uncertain  none of their posts fits clearly, and guesses are not allowed
--   nofit      none of their moved posts fits the dates
--   before     written before the group's limit
--   after      written after the Facebook group was marked permanently moved
CREATE OR REPLACE FUNCTION app_fb_import_waiting_status(p_group_id bigint)
  RETURNS TABLE (person_code text, waiting integer, status text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
  WITH mine AS (
    SELECT w.person_code, w.outcome, w.original_at,
           (SELECT count(*) FROM fb_imports i
             WHERE i.group_id = w.group_id AND (i.author_code = w.person_code OR w.person_code = ANY (i.former_codes)) AND i.user_id <> w.author_id) AS movers,
           (SELECT bool_and(i.accept_replies) FROM fb_imports i
             WHERE i.group_id = w.group_id AND (i.author_code = w.person_code OR w.person_code = ANY (i.former_codes)) AND i.user_id <> w.author_id) AS accepts,
           (SELECT s.since FROM fb_import_settings s WHERE s.group_id = w.group_id) AS since,
           (SELECT s.closed_at FROM fb_import_settings s WHERE s.group_id = w.group_id) AS closed
      FROM fb_import_waiting w
     WHERE w.group_id = p_group_id
       AND w.author_id = app_current_user_id()
       AND w.placed_post_id IS NULL
  )
  SELECT person_code, count(*)::int,
         CASE WHEN since IS NOT NULL AND original_at < since THEN 'before'
              WHEN closed IS NOT NULL AND original_at > closed THEN 'after'
              WHEN movers = 0 THEN 'absent'
              WHEN movers > 1 THEN 'collision'
              WHEN NOT accepts THEN 'optout'
              WHEN outcome = 'uncertain' THEN 'uncertain'
              ELSE 'nofit' END AS status
    FROM mine
   GROUP BY 1, 3
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_fb_import_waiting_status(bigint) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_fb_import_waiting_status(bigint) TO theta_app;--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Placing every waiting comment that can be placed. Nobody is asked.
-- ---------------------------------------------------------------------------
-- A comment is placed when exactly ONE member who moved carries its code, as
-- their name or a former one (two would be two people with the same name),
-- that member allows replies under their posts, and it was written between
-- the group's limit and the day the Facebook group was permanently moved.
--
-- THE EXPORT HAS NO POST IDS, so the place is chosen among that member's
-- moved posts written in the 30 days before the comment, each scored on
--   time     replies mostly come within hours: 1 / (1 + hours / 12)
--   company  other comments already under that post within six hours of this
--            one: a conversation in progress (0.5 each, at most 1.5)
--   words    words of five letters or more the two share (0.4 each, at most 1.5)
-- and the comment goes under the best. It is CLEAR when that post is the only
-- one within a week, or beats the next by 0.5 or more. An unclear one is placed
-- only if its author allowed guesses; otherwise it waits, marked `uncertain`.
-- A reply to one of the member's COMMENTS is scored the same way among their
-- comments of the week before, and goes under the post that comment sits on.
-- Repeated until nothing moves, because a reply can only find its place once
-- the comment it answers has found its own.
--
-- SECURITY DEFINER because the rows are other members' (a waiting comment
-- becomes a post under its author's name), but it does only what both people
-- chose: the author by moving their comments, the other by allowing replies.
-- Silent, like the import itself: written published, with its Facebook date,
-- its photos attached, and no notification.
CREATE OR REPLACE FUNCTION app_fb_import_place(p_group_id bigint) RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
DECLARE
  w record;
  pick record;
  limit_at timestamptz;
  closed timestamptz;
  best_id bigint;
  best_score double precision;
  next_score double precision;
  in_week integer;
  clear boolean;
  made bigint;
  moved integer;
  total integer := 0;
  roots bigint[] := '{}';
BEGIN
  IF NOT app_is_active_member(p_group_id) THEN
    RETURN 0;
  END IF;
  SELECT s.since, s.closed_at INTO limit_at, closed FROM fb_import_settings s WHERE s.group_id = p_group_id;
  FOR pass IN 1..4 LOOP
    moved := 0;
    FOR w IN
      SELECT wt.*, t.user_id AS target_id, t.id AS target_import, a.place_uncertain
        FROM fb_import_waiting wt
        JOIN fb_imports a ON a.id = wt.import_id
        JOIN LATERAL (
               SELECT i.user_id, i.id, i.accept_replies,
                      count(*) OVER () AS movers
                 FROM fb_imports i
                WHERE i.group_id = wt.group_id AND (i.author_code = wt.person_code OR wt.person_code = ANY (i.former_codes)) AND i.user_id <> wt.author_id
             ) t ON t.movers = 1 AND t.accept_replies
       WHERE wt.group_id = p_group_id AND wt.placed_post_id IS NULL
         AND (limit_at IS NULL OR wt.original_at >= limit_at)
         AND (closed IS NULL OR wt.original_at <= closed)
       ORDER BY wt.original_at
    LOOP
      best_id := NULL; best_score := NULL; next_score := NULL;
      FOR pick IN
        SELECT cand.id AS place_id, cand.created_at,
               1.0 / (1.0 + extract(epoch FROM (w.original_at - cand.created_at)) / 43200.0)
               + least(1.5, 0.5 * (SELECT count(*) FROM posts o
                                    WHERE o.parent_id = cand.root AND o.deleted_at IS NULL
                                      AND abs(extract(epoch FROM (o.created_at - w.original_at))) <= 21600))
               + least(1.5, 0.4 * cardinality(ARRAY(
                   SELECT unnest(app_fb_import_words(w.body_raw))
                   INTERSECT
                   SELECT unnest(app_fb_import_words(cand.body_raw)))))
               AS score
          FROM (
            SELECT p.id, p.id AS root, p.created_at, p.body_raw FROM posts p
             WHERE w.on_kind = 'post' AND p.fb_import_id = w.target_import
               AND p.parent_id IS NULL AND p.deleted_at IS NULL
               AND p.created_at <= w.original_at AND p.created_at >= w.original_at - interval '30 days'
            UNION ALL
            SELECT p.parent_id, p.parent_id, p.created_at, p.body_raw FROM posts p
             WHERE w.on_kind = 'comment' AND p.group_id = p_group_id AND p.author_id = w.target_id
               AND p.parent_id IS NOT NULL AND p.fb_import_id IS NOT NULL AND p.deleted_at IS NULL
               AND p.created_at <= w.original_at AND p.created_at >= w.original_at - interval '7 days'
          ) cand
         ORDER BY score DESC, cand.created_at DESC
      LOOP
        IF best_id IS NULL THEN
          best_id := pick.place_id; best_score := pick.score;
        ELSIF next_score IS NULL AND pick.place_id <> best_id THEN
          next_score := pick.score;
        END IF;
      END LOOP;
      IF best_id IS NULL THEN
        UPDATE fb_import_waiting SET outcome = 'nofit' WHERE id = w.id;
        CONTINUE;
      END IF;
      SELECT count(*) INTO in_week FROM posts p
       WHERE w.on_kind = 'post' AND p.fb_import_id = w.target_import AND p.parent_id IS NULL AND p.deleted_at IS NULL
         AND p.created_at <= w.original_at AND p.created_at >= w.original_at - interval '7 days';
      clear := (next_score IS NULL AND (w.on_kind = 'comment' OR in_week = 1))
               OR (next_score IS NOT NULL AND best_score - next_score >= 0.5);
      IF NOT clear AND NOT w.place_uncertain THEN
        UPDATE fb_import_waiting SET outcome = 'uncertain' WHERE id = w.id;
        CONTINUE;
      END IF;
      INSERT INTO posts (container_type, container_id, group_id, parent_id, author_id,
                         body_raw, body_html, body_blocks, fb_import_id,
                         created_at, updated_at, published_at, bumped_at)
      VALUES ('group', p_group_id, p_group_id, best_id, w.author_id,
              w.body_raw, w.body_html, w.body_blocks, w.import_id,
              w.original_at, w.original_at, w.original_at, w.original_at)
      RETURNING id INTO made;
      INSERT INTO post_attachments (post_id, upload_id, position, kind)
      SELECT made, (m.value ->> 'uploadId')::bigint, (m.ordinality - 1)::smallint, (m.value ->> 'kind')::attachment_kind
        FROM jsonb_array_elements(w.media) WITH ORDINALITY AS m(value, ordinality);
      UPDATE fb_import_waiting
         SET placed_post_id = made, outcome = NULL, confidence = CASE WHEN clear THEN 'matched' ELSE 'guess' END
       WHERE id = w.id;
      roots := roots || best_id;
      moved := moved + 1;
    END LOOP;
    total := total + moved;
    EXIT WHEN moved = 0;
  END LOOP;
  -- Imported comments always hang directly under a top-level post.
  UPDATE posts r
     SET reply_count = (SELECT count(*)::int FROM posts c
                         WHERE c.parent_id = r.id AND c.deleted_at IS NULL AND c.published_at IS NOT NULL)
   WHERE r.id = ANY (roots);
  RETURN total;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_fb_import_place(bigint) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_fb_import_place(bigint) TO theta_app;--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- A member who stops allowing replies: the replies placed under their posts go back to waiting.
-- ---------------------------------------------------------------------------
-- Deleting the placed comment is enough: its waiting row survives
-- (`placed_post_id` ON DELETE SET NULL) and can be placed again if they allow
-- replies again. DEFINER because those comments are other members' rows.
CREATE OR REPLACE FUNCTION app_fb_import_unplace_replies(p_group_id bigint) RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
DECLARE
  roots bigint[];
BEGIN
  -- Two statements, not one: a query that deletes in a CTE still SEES the
  -- deleted rows, so counting in the same statement would count them.
  WITH me AS (
         SELECT i.id FROM fb_imports i
          WHERE i.group_id = p_group_id AND i.user_id = app_current_user_id()),
       gone AS (
         DELETE FROM posts c
          USING fb_import_waiting w, posts r, me
          WHERE w.group_id = p_group_id AND w.placed_post_id = c.id
            AND r.id = c.parent_id AND r.fb_import_id = me.id
         RETURNING c.parent_id)
  SELECT coalesce(array_agg(parent_id), '{}') INTO roots FROM gone;
  UPDATE posts r
     SET reply_count = (SELECT count(*)::int FROM posts c
                         WHERE c.parent_id = r.id AND c.deleted_at IS NULL AND c.published_at IS NOT NULL)
   WHERE r.id = ANY (roots);
  RETURN cardinality(roots);
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_fb_import_unplace_replies(bigint) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_fb_import_unplace_replies(bigint) TO theta_app;--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- How far the move has come, for the group's admins: counts, never names.
-- ---------------------------------------------------------------------------
--   moved           members who have moved
--   waiting         comments by those who moved that wait for someone who has not
--   waiting_people  how many different people those comments wait for
-- DEFINER because the waiting rows are their authors' own.
CREATE OR REPLACE FUNCTION app_fb_import_progress(p_group_id bigint)
  RETURNS TABLE (moved integer, waiting integer, waiting_people integer)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
  SELECT (SELECT count(*)::int FROM fb_imports i WHERE i.group_id = p_group_id),
         count(w.id)::int,
         count(DISTINCT w.person_code)::int
    FROM (SELECT 1) one
    LEFT JOIN fb_import_waiting w
      ON w.group_id = p_group_id AND w.placed_post_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM fb_imports i
                      WHERE i.group_id = p_group_id AND i.user_id <> w.author_id
                        AND (i.author_code = w.person_code OR w.person_code = ANY (i.former_codes)))
   WHERE app_is_group_admin(p_group_id) OR app_is_platform_admin()
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_fb_import_progress(bigint) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_fb_import_progress(bigint) TO theta_app;
