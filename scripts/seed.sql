-- Seed users (passwords: admin123 / assessor123, bcrypt hash rounds=12)
INSERT INTO "User" (id, email, name, "passwordHash", role, active, "createdAt")
VALUES
  ('admin-seed-id', 'admin@clio.cat', 'Administrador', '$2b$12$K.0HwpsoPDy9M/cEvtunDOH7u5TUy8dHp2rJHxAOCmT7zyGlGLBe2', 'ADMIN', true, NOW()),
  ('assessor-seed-id', 'assessor@clio.cat', 'Assessor', '$2b$12$K.0HwpsoPDy9M/cEvtunDOH7u5TUy8dHp2rJHxAOCmT7zyGlGLBe2', 'ASSESSOR', true, NOW())
ON CONFLICT (email) DO NOTHING;

-- Seed comissions
INSERT INTO "Comissio" (id, nom, color, "createdAt") VALUES
  (gen_random_uuid()::text, 'Afers Institucionals', '#2563EB', NOW()),
  (gen_random_uuid()::text, 'Economia i Hisenda', '#D97706', NOW()),
  (gen_random_uuid()::text, 'Educació', '#16A34A', NOW()),
  (gen_random_uuid()::text, 'Medi Ambient i Sostenibilitat', '#059669', NOW()),
  (gen_random_uuid()::text, 'Salut', '#DC2626', NOW()),
  (gen_random_uuid()::text, 'Cultura i Llengua', '#7C3AED', NOW()),
  (gen_random_uuid()::text, 'Justícia i Drets Humans', '#0891B2', NOW()),
  (gen_random_uuid()::text, 'Habitatge i Territori', '#EA580C', NOW()),
  (gen_random_uuid()::text, 'Treball, Afers Socials i Famílies', '#BE185D', NOW()),
  (gen_random_uuid()::text, 'Empresa i Coneixement', '#1D4ED8', NOW()),
  (gen_random_uuid()::text, 'Acció Climàtica, Alimentació i Agenda Rural', '#15803D', NOW()),
  (gen_random_uuid()::text, 'Igualtat i Feminisme', '#9333EA', NOW()),
  (gen_random_uuid()::text, 'Mobilitat i Infraestructures', '#B45309', NOW()),
  (gen_random_uuid()::text, 'Interior', '#374151', NOW()),
  (gen_random_uuid()::text, 'Presidència', '#0f4c81', NOW())
ON CONFLICT (nom) DO NOTHING;
