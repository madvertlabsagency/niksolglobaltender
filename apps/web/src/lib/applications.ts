export const APPLICATION_STAGES = [
  { key: "shortlisted", label: "Shortlisted", tone: "neutral" },
  { key: "preparing", label: "Preparing bid", tone: "info" },
  { key: "internal_review", label: "Internal review", tone: "info" },
  { key: "submitted", label: "Applied / submitted", tone: "accent" },
  { key: "waiting_result", label: "Waiting for result", tone: "warning" },
  { key: "won", label: "Won", tone: "accent" },
  { key: "lost", label: "Lost", tone: "danger" },
  { key: "withdrawn", label: "Withdrawn", tone: "neutral" },
  { key: "not_submitted", label: "Not submitted", tone: "neutral" },
] as const;
export type ApplicationStage = (typeof APPLICATION_STAGES)[number]["key"];
export const stageLabel = (k: string | null | undefined) => APPLICATION_STAGES.find((s) => s.key === k)?.label ?? "Not in pipeline";
