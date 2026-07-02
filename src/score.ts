import type { Finding, ScoreResult, CategoryScore } from "./types.js";
import type { ParsedResume } from "./types.js";
import type { ParsedPosting } from "./jobPosting.js";
import { runChecks } from "./checks.js";

const PASSING_THRESHOLD = 85;

// Each check's category + importance weight (independent of pass/fail).
const CHECK_META: Record<string, { category: string; weight: number }> = {
  text_layer: { category: "format", weight: 3 },
  single_column_layout: { category: "format", weight: 3 },
  no_header_footer: { category: "format", weight: 3 },
  contact_info_present: { category: "format", weight: 3 },
  standard_section_headers: { category: "format", weight: 2 },
  no_icons_glyphs: { category: "format", weight: 2 },
  consistent_dates: { category: "format", weight: 2 },
  exact_title_match: { category: "title", weight: 3 },
  keyword_coverage: { category: "keywords", weight: 3 },
};

const CATEGORY_WEIGHTS: Record<string, number> = {
  format: 0.4,
  keywords: 0.35,
  title: 0.25,
};

function scoreCategories(findings: Finding[]): Record<string, CategoryScore> {
  const earned: Record<string, number> = {};
  const total: Record<string, number> = {};

  for (const f of findings) {
    const meta = CHECK_META[f.id];
    if (!meta) continue;
    total[meta.category] = (total[meta.category] ?? 0) + meta.weight;
    // Graded credit when present; otherwise binary pass/fail.
    const credit = f.partial !== undefined ? f.partial : f.status === "pass" ? 1 : 0;
    earned[meta.category] = (earned[meta.category] ?? 0) + meta.weight * credit;
  }

  const out: Record<string, CategoryScore> = {};
  for (const cat of Object.keys(CATEGORY_WEIGHTS)) {
    const t = total[cat] ?? 0;
    out[cat] = {
      score: t === 0 ? 100 : Math.round(((earned[cat] ?? 0) / t) * 100),
      weight: CATEGORY_WEIGHTS[cat],
    };
  }
  return out;
}

function buildNextAction(fails: Finding[]): string {
  if (fails.length === 0) return "No changes needed — resume passes all checks.";
  const criticals = fails.filter((f) => f.severity === "critical");
  if (criticals.length > 0) {
    const ids = criticals.map((f) => f.id).join(", ");
    return `Fix the ${criticals.length} critical issue(s) first before anything else: ${ids}.`;
  }
  return `Address the ${fails.length} remaining warning(s): ${fails.map((f) => f.id).join(", ")}.`;
}

/** Run all checks and assemble the loop-drivable feedback object. */
export function scoreResume(r: ParsedResume, posting: ParsedPosting): ScoreResult {
  const findings = runChecks(r, posting);
  const category_scores = scoreCategories(findings);

  const overall = Math.round(
    Object.values(category_scores).reduce((sum, c) => sum + c.score * c.weight, 0)
  );

  const fails = findings.filter((f) => f.status === "fail");
  const criticalCount = fails.filter((f) => f.severity === "critical").length;
  const warningCount = fails.filter((f) => f.severity === "warning").length;

  // Failures first (critical before warning), then passes — the model reads top-down.
  const rank = (f: Finding) =>
    f.status === "pass" ? 2 : f.severity === "critical" ? 0 : 1;
  const sorted = [...findings].sort((a, b) => rank(a) - rank(b));

  return {
    score: overall,
    passing_threshold: PASSING_THRESHOLD,
    should_continue: overall < PASSING_THRESHOLD,
    summary:
      fails.length === 0
        ? `Passes all checks with a score of ${overall}.`
        : `Score ${overall}. ${criticalCount} critical, ${warningCount} warning(s) to fix.`,
    category_scores,
    findings: sorted,
    next_action: buildNextAction(fails),
  };
}
