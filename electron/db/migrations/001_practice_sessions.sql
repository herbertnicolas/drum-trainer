CREATE TABLE songs (
  id text PRIMARY KEY,
  title text NOT NULL
);

CREATE TABLE practice_sessions (
  id uuid PRIMARY KEY,
  song_id text NOT NULL REFERENCES songs (id),
  started_at timestamptz NOT NULL,
  module_name text NOT NULL,
  output_name text NOT NULL,
  -- Null when the audio output was never calibrated.
  calibration_ms double precision,
  bpm double precision NOT NULL,
  -- Limits used to judge this session, as they may change later.
  good_ms double precision NOT NULL,
  window_ms double precision NOT NULL,
  accuracy double precision NOT NULL CHECK (accuracy BETWEEN 0 AND 1),
  best_streak integer NOT NULL
);

CREATE INDEX practice_sessions_by_song ON practice_sessions (song_id, started_at DESC);

-- Every hit as played, so that old sessions can be judged again with other limits.
CREATE TABLE hits (
  session_id uuid NOT NULL REFERENCES practice_sessions (id) ON DELETE CASCADE,
  position integer NOT NULL,
  piece text NOT NULL,
  -- On the song clock, before discounting the calibration.
  time_ms double precision NOT NULL,
  velocity smallint NOT NULL,
  result text NOT NULL CHECK (result IN ('good', 'early', 'late', 'extra', 'ignored')),
  PRIMARY KEY (session_id, position)
);

CREATE TABLE note_results (
  session_id uuid NOT NULL REFERENCES practice_sessions (id) ON DELETE CASCADE,
  note_id integer NOT NULL,
  piece text NOT NULL,
  time_ms double precision NOT NULL,
  result text NOT NULL CHECK (result IN ('good', 'early', 'late', 'missed')),
  -- Null when missed.
  delta_ms double precision,
  wrong_articulation boolean NOT NULL,
  PRIMARY KEY (session_id, note_id)
);
