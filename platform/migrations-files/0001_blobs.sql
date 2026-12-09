-- File storage for the free plan when R2 is not turned on (see worker/storage.js).
-- Each file is split into parts of about 1.2 MB of base64 text, below D1's 2 MB row limit.
CREATE TABLE IF NOT EXISTS blobs (
  key  TEXT NOT NULL,
  part INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (key, part)
);
