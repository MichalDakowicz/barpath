-- Details a lifter adds to a PR: bodyweight that day, a link to a video (link only, nothing
-- stored), and the plates loaded per side, heaviest first.

alter table public.workout_set
  add column bodyweight numeric(5, 2) check (bodyweight > 0 and bodyweight < 500),
  add column video_url text check (video_url ~ '^https?://' and length(video_url) <= 500),
  add column plates jsonb check (jsonb_typeof(plates) = 'array' and jsonb_array_length(plates) <= 30);
