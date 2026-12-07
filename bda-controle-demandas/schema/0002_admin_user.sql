-- Migration: Reset users and create Admin account
-- Delete all existing sessions and users
DELETE FROM sessions;
DELETE FROM users;

-- Create Admin user
INSERT INTO users (id, nome, email, password_hash, perfil, ativo)
VALUES (
  'admin-00000000-0000-0000-0000-000000000000',
  'Admin',
  'admin@bda.inf.amv.eb.mil.br',
  'pbkdf2_sha256$100000$4b701066229a1de79be717dea982f8f1$e0b83e380e07edcd4f8f51755c790a6fafc63faf84601e375cccde3592460926',
  'Gestor / Chefia',
  1
);
