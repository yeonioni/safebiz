// Which step wording an action shows. Completed steps are stored by position, so progress has to keep
// the list it was ticked against even after the wording in rules.json changes.

// These actions had no written steps at first; their steps were the sentences of `method`.
// Progress saved back then has no `steps` of its own and still counts positions in that list.
const formerlyUnwritten = new Set(`
  S-003 S-004 S-007 S-008 S-011 S-012 S-013 S-014 S-016 S-017 S-018 S-019 S-023 S-024 S-025 S-026 S-027 S-028
  S-029 C-002 C-003 C-006 C-007 C-008 C-009 C-010 C-011 C-012 C-013 C-014 C-015 C-016 C-017 C-018 C-019 C-020
  C-022 C-023 C-024 C-025 C-026 C-027 C-028 C-029 C-030 C-031 C-032 C-033 C-034 C-035 C-036 C-037 C-038 C-039
  C-040 K-001 K-002 K-004 K-005 K-006 K-007 K-008 K-009 K-010 K-011 K-012 K-013 K-014 K-015 K-016 K-017 K-018
  K-019 M-001 M-002 M-003 M-004 M-005 M-006 M-008 M-009 M-010 M-011 M-012 M-013 M-014 M-015 M-016
`.trim().split(/\s+/));

export const sentences = text => String(text || '').split(/(?<=\.)\s+|\n/)
  .map(line => line.trim().replace(/\.$/, '')).filter(Boolean);

export function stepsFor(action, baseline, tracking) {
  const started = Boolean(tracking?.completed?.length);
  if (started && tracking.steps?.length) return tracking.steps;
  const unwritten = started && formerlyUnwritten.has(action.id);
  const written = action.steps?.length ? action.steps : unwritten ? [] : baseline?.steps || [];
  const steps = written.length ? written : sentences(action.method).slice(0, 4);
  return steps.length ? steps : ['실행 후 확인 지표 기록'];
}
