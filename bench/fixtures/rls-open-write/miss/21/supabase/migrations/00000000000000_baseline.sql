CREATE TABLE IF NOT EXISTS "public"."point_deductions" ("id" uuid PRIMARY KEY, "team_id" uuid, "points" integer);
ALTER TABLE "public"."point_deductions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "point_deductions_read" ON "public"."point_deductions" FOR SELECT USING (true);
CREATE POLICY "point_deductions_insert" ON "public"."point_deductions" FOR INSERT TO "service_role" WITH CHECK (true);
CREATE POLICY "point_deductions_update" ON "public"."point_deductions" FOR UPDATE TO "service_role" USING (true) WITH CHECK (true);
