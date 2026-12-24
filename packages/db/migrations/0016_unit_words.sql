-- The unit is picked from a list now and is a word, not a letter: "هزار تومان" has 10 characters and
-- "میلیون تومان" 12, but the column only took 8, so saving them always failed. The app already
-- validates at 24.
ALTER TABLE homes DROP CONSTRAINT IF EXISTS homes_unit_suffix_check;
ALTER TABLE homes ADD CONSTRAINT homes_unit_suffix_check CHECK (length(unit_suffix) <= 24);
