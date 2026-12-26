# Later

- [ ] block weeks: accessories get heavy doubles too (lateral raise 15 x 10 kg becomes 2 x 15 kg), when a cycle reaches its realization week (`prescribe.ts`)
- [ ] block weeks: the same lift gets a max attempt twice in one week, when two sessions start with it and the test week comes (`prescribe.ts`)
- [ ] load suggestion: a lift planned at 1 RIR never goes up and one at 0 RIR goes down 5%, because the table ignores the planned effort (`progression.ts`)
- [ ] plan draft: weights on the main lifts of a size plan never change, when the lifter accepts the draft as it is; it also ignores experience, and the MCP draft ignores session minutes and priority lifts (`coach/generate.ts`)
- [ ] pull-ups: the e1RM of a weighted pull-up is far off, because only the added weight counts (`e1rm.ts`)
- [ ] coach: undoing a profile change overwrites a newer edit of the same fields (`undoProfile`)
- [ ] coach: no active plan until the lifter taps again, when the connection drops between the two writes of accepting or undoing a new plan (one database transaction would solve it)
- [ ] plans: an accepted change is overwritten, when the lifter edits the plan in the seconds while the accept is still running
- [ ] plans: an old, unrefreshed browser tab overwrites an agent's edit, when the lifter saves the plan there
