/** What a Coach screen says while a tool runs. Every tool the coach or the planner has needs a line. */
const TOOL_LABELS: Record<string, string> = {
  get_history: "Reading your history",
  get_prs: "Checking your records",
  get_plan: "Reading your plan",
  get_gym: "Checking your gym",
  get_profile: "Reading your profile",
  get_feedback: "Reading your workout feedback",
  get_readiness: "Checking your readiness",
  search_exercises: "Searching exercises",
  weekly_volume: "Counting your weekly sets",
  calc_e1rm: "Estimating your max",
  calc_load: "Working out the weights",
  plate_math: "Loading the bar",
  get_planning_guide: "Checking the training guide",
  plan_work: "Working on your plan",
  generate_plan: "Building a plan",
  generate_plan_draft: "Drafting your plan",
  propose_plan: "Writing up your plan",
  keep_plan: "Writing up your plan",
  propose_plan_change: "Drafting a plan change",
  show: "Drawing it for you",
  ask_user: "Preparing a question",
  save_note: "Saving a note",
  update_profile: "Updating your profile",
};

export const coachToolLabel = (name: string): string => TOOL_LABELS[name] ?? "Working it out";
