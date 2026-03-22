-- =============================================================================
-- NextAuth.js Session Tables  (schema: next_auth)
-- =============================================================================
-- Run this migration ONCE against your PostgreSQL database before starting
-- the application. All NextAuth tables live in the dedicated "next_auth"
-- schema, keeping them isolated from application tables (sysadmin.*, etc.).
--
-- auth.ts configures the pg pool with  search_path = next_auth
-- so the adapter resolves table names to this schema automatically.
-- =============================================================================

-- Required for UUID generation (already available in most PG installations)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Dedicated schema for all NextAuth system tables
CREATE SCHEMA IF NOT EXISTS next_auth;

-- ─── Users ──────────────────────────────────────────────────────────────────
-- Created automatically by NextAuth when a user signs in for the first time.
-- The email here will match sysadmin.user_t.user_name for authorization.
CREATE TABLE IF NOT EXISTS next_auth.users (
  id              TEXT         NOT NULL DEFAULT gen_random_uuid()::text,
  name            VARCHAR(255),
  email           VARCHAR(255) UNIQUE,
  "emailVerified" TIMESTAMPTZ,
  image           TEXT,
  CONSTRAINT users_pkey PRIMARY KEY (id)
);

-- ─── OAuth Accounts ──────────────────────────────────────────────────────────
-- Links a user to a Microsoft Entra ID OAuth account.
CREATE TABLE IF NOT EXISTS next_auth.accounts (
  id                  TEXT         NOT NULL DEFAULT gen_random_uuid()::text,
  "userId"            TEXT         NOT NULL,
  type                VARCHAR(255) NOT NULL,
  provider            VARCHAR(255) NOT NULL,
  "providerAccountId" VARCHAR(255) NOT NULL,
  refresh_token       TEXT,
  access_token        TEXT,
  expires_at          BIGINT,
  token_type          VARCHAR(255),
  scope               VARCHAR(255),
  id_token            TEXT,
  session_state       VARCHAR(255),
  CONSTRAINT accounts_pkey        PRIMARY KEY (id),
  CONSTRAINT accounts_userId_fkey FOREIGN KEY ("userId")
    REFERENCES next_auth.users (id) ON DELETE CASCADE
);

-- ─── Database Sessions ────────────────────────────────────────────────────────
-- One row per active user session. Replaced by a new row on each sign-in.
CREATE TABLE IF NOT EXISTS next_auth.sessions (
  id             TEXT        NOT NULL DEFAULT gen_random_uuid()::text,
  "userId"       TEXT        NOT NULL,
  expires        TIMESTAMPTZ NOT NULL,
  "sessionToken" TEXT        NOT NULL,
  CONSTRAINT sessions_pkey         PRIMARY KEY (id),
  CONSTRAINT sessions_token_key    UNIQUE ("sessionToken"),
  CONSTRAINT sessions_userId_fkey  FOREIGN KEY ("userId")
    REFERENCES next_auth.users (id) ON DELETE CASCADE
);

-- ─── Verification Tokens ──────────────────────────────────────────────────────
-- Used for passwordless e-mail sign-in (not used here, but required by the adapter).
CREATE TABLE IF NOT EXISTS next_auth.verification_tokens (
  identifier TEXT        NOT NULL,
  token      TEXT        NOT NULL,
  expires    TIMESTAMPTZ NOT NULL,
  CONSTRAINT verification_tokens_pkey PRIMARY KEY (identifier, token)
);

-- =============================================================================
-- User Login / Logout Audit Log  (schema: sysadmin)
-- =============================================================================
-- Tracks every explicit sign-in and sign-out for each user.
-- login_time  — set on sign-in via NextAuth events.signIn
-- logout_time — set on explicit sign-out via NextAuth events.signOut
--               (remains NULL if session expires without an explicit sign-out)
-- =============================================================================

CREATE TABLE IF NOT EXISTS sysadmin.user_login_log_t (
  log_id      BIGSERIAL    NOT NULL,
  user_id     INTEGER      NOT NULL,
  login_time  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  logout_time TIMESTAMPTZ,
  ip_address  VARCHAR(45),
  CONSTRAINT user_login_log_t_pkey      PRIMARY KEY (log_id),
  CONSTRAINT user_login_log_t_user_fkey FOREIGN KEY (user_id)
    REFERENCES sysadmin.user_t (user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_login_log_user_id    ON sysadmin.user_login_log_t (user_id);
CREATE INDEX IF NOT EXISTS idx_login_log_login_time ON sysadmin.user_login_log_t (login_time DESC);
