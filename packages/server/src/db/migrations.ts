/**
 * Idempotent PostgreSQL migration for PR 1.2 (`word_contexts` table + `user_cards.card_json` `contexts[]` backfill).
 * Kept in sync with `packages/server/drizzle/0001_word_contexts.sql` so single-file esbuild bundles
 * execute migrations reliably at server startup without external file-path dependencies.
 */
export const WORD_CONTEXTS_MIGRATION_SQL = `
  CREATE TABLE IF NOT EXISTS word_contexts (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_id TEXT NOT NULL,
    id TEXT NOT NULL,
    source_type TEXT NOT NULL,
    sentence TEXT NOT NULL,
    translation TEXT,
    surface_word TEXT,
    source_url TEXT,
    source_title TEXT,
    source TEXT,
    source_label TEXT,
    video_id TEXT,
    timestamp_sec DOUBLE PRECISION,
    location TEXT,
    media_blob_key TEXT,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, card_id, id)
  );
  CREATE INDEX IF NOT EXISTS word_contexts_user_card_idx
    ON word_contexts (user_id, card_id, captured_at);

  INSERT INTO word_contexts (
    user_id,
    card_id,
    id,
    source_type,
    sentence,
    translation,
    surface_word,
    source_url,
    source_title,
    source,
    source_label,
    video_id,
    timestamp_sec,
    media_blob_key,
    captured_at
  )
  SELECT
    ce.user_id,
    ce.card_id,
    ce.id,
    CASE
      WHEN ce.source IN ('book', 'epub') THEN 'book'
      WHEN ce.source IN ('web', 'article', 'reader') THEN 'web'
      WHEN ce.source = 'manual' AND COALESCE(ce.video_id, '') = '' AND COALESCE(ce.source_url, '') = '' THEN 'manual'
      ELSE 'video'
    END AS source_type,
    BTRIM(ce.context_sentence) AS sentence,
    NULLIF(BTRIM(ce.context_translation), '') AS translation,
    NULLIF(BTRIM(ce.surface_word), '') AS surface_word,
    NULLIF(BTRIM(ce.source_url), '') AS source_url,
    NULLIF(BTRIM(ce.video_title), '') AS source_title,
    NULLIF(BTRIM(ce.source), '') AS source,
    NULLIF(BTRIM(ce.source_label), '') AS source_label,
    NULLIF(BTRIM(ce.video_id), '') AS video_id,
    FLOOR(GREATEST(0, ce.timestamp_sec)),
    NULLIF(BTRIM(ce.media_blob_key), '') AS media_blob_key,
    ce.created_at
  FROM card_encounters ce
  WHERE BTRIM(ce.context_sentence) <> ''
  ON CONFLICT (user_id, card_id, id) DO NOTHING;

  UPDATE user_cards
  SET card_json = CASE
    WHEN BTRIM(COALESCE(card_json->>'contextSentence', card_json->>'sentence', card_json->>'context', '')) <> '' THEN
      jsonb_set(
        card_json,
        '{contexts}',
        jsonb_build_array(
          jsonb_strip_nulls(
            jsonb_build_object(
              'id', 'ctx_legacy_' || md5(
                COALESCE(card_json->>'source', 'video') || '|' ||
                COALESCE(card_json->>'sourceUrl', card_json->>'videoUrl', card_json->>'videoId', '') || '|' ||
                LOWER(BTRIM(COALESCE(card_json->>'contextSentence', card_json->>'sentence', card_json->>'context', ''))) || '|' ||
                COALESCE(card_json->>'timestampSec', '0')
              ),
              'sourceType', CASE
                WHEN COALESCE(card_json->>'source', '') IN ('book', 'epub') THEN 'book'
                WHEN COALESCE(card_json->>'source', '') IN ('web', 'article', 'reader') THEN 'web'
                WHEN COALESCE(card_json->>'source', '') = 'manual'
                     AND COALESCE(card_json->>'videoId', '') = ''
                     AND COALESCE(card_json->>'sourceUrl', card_json->>'videoUrl', '') = '' THEN 'manual'
                ELSE 'video'
              END,
              'sentence', BTRIM(COALESCE(card_json->>'contextSentence', card_json->>'sentence', card_json->>'context', '')),
              'translation', NULLIF(BTRIM(COALESCE(card_json->>'contextTranslation', '')), ''),
              'surfaceWord', NULLIF(BTRIM(COALESCE(card_json->>'word', '')), ''),
              'sourceUrl', NULLIF(BTRIM(COALESCE(card_json->>'sourceUrl', card_json->>'videoUrl', '')), ''),
              'sourceTitle', NULLIF(BTRIM(COALESCE(card_json->>'sourceTitle', card_json->>'videoTitle', '')), ''),
              'source', NULLIF(BTRIM(COALESCE(card_json->>'source', '')), ''),
              'sourceLabel', NULLIF(BTRIM(COALESCE(card_json->>'sourceLabel', '')), ''),
              'videoId', NULLIF(BTRIM(COALESCE(card_json->>'videoId', '')), ''),
              'timestampSec', COALESCE((card_json->>'timestampSec')::double precision, 0),
              'mediaBlobKey', NULLIF(BTRIM(COALESCE(card_json->>'mediaBlobKey', '')), ''),
              'capturedAt', COALESCE(NULLIF(BTRIM(card_json->>'createdAt'), ''), to_jsonb(updated_at)#>>'{}')
            )
          )
        )
      )
    ELSE
      jsonb_set(card_json, '{contexts}', '[]'::jsonb)
  END
  WHERE NOT (card_json ? 'contexts');
`;
