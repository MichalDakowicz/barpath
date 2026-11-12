-- Two exercises missing from free-exercise-db, needed for plans imported from other apps.
-- Our own entries: no source_id or images.

insert into public.exercise (id, name, short_name, primary_muscles, equipment, movement_pattern, is_compound, accent, category, level, force, mechanic, secondary_muscles, instructions) values
('dragon_flag', 'Dragon Flag', 'dragon flag', array['abdominals'], 'body only', 'core', true, 'pink', 'strength', 'expert', 'pull', 'compound', array['lower back'],
  array['Lie on a flat bench and grip it behind your head.', 'Brace, then lift your hips and legs until your body is a straight line resting on your upper back.', 'Lower the straight body slowly until it hovers just above the bench, then raise it again without bending at the hips.']),
('dumbbell_incline_y_raise', 'Dumbbell Incline Y Raise', 'y raise', array['shoulders'], 'dumbbell', 'isolation', false, 'orange', 'strength', 'beginner', 'pull', 'isolation', array['middle back', 'traps'],
  array['Lie chest-down on an incline bench with a light dumbbell in each hand, arms hanging.', 'Thumbs up, raise the arms forward and out into a Y until they line up with your body.', 'Pause, then lower under control.']);
