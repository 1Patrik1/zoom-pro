ALTER TABLE "CollisionAlert"
  ADD COLUMN IF NOT EXISTS "coordinates3d" JSONB;
