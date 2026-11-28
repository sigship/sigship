CREATE TABLE IF NOT EXISTS "public"."club_categories" ("id" uuid PRIMARY KEY, "name" text);
ALTER TABLE "public"."club_categories" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow authenticated users to update club_categories" ON "public"."club_categories" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);
