-- Push subscriptions for the daily knock. Only these fields are stored: an anonymous id,
-- the push endpoint and keys, the reminder schedule, and the derived send times.
-- No progress, streak, lesson, or personal data ever reaches the server.
CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  reminder_time TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  quiet_start TEXT,
  quiet_end TEXT,
  next_send_at INTEGER NOT NULL,
  last_knock_at INTEGER
);

CREATE INDEX idx_next_send ON subscriptions(next_send_at);
