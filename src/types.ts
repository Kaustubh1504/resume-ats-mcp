export type Severity = "critical" | "warning" | "info";
export type Status = "pass" | "fail";

export interface Finding {
  id: string;
  severity: Severity;
  status: Status;
  /** What the checker actually observed in the resume. Grounds the model. */
  found: string;
  /** Imperative instruction: exactly what to change. Empty when status is pass. */
  fix: string;
  /** Why it matters (from the ATS research). */
  impact: string;
  /**
   * Graded credit 0..1 for checks that aren't purely binary (e.g. keyword
   * coverage). When set, scoring uses it instead of pass=1/fail=0.
   */
  partial?: number;
}

export interface CategoryScore {
  score: number; // 0-100
  weight: number; // fraction, categories sum to 1
}

export interface ScoreResult {
  score: number; // 0-100 weighted overall
  passing_threshold: number;
  should_continue: boolean; // score < passing_threshold
  summary: string;
  category_scores: Record<string, CategoryScore>;
  findings: Finding[];
  next_action: string;
}

/** One positional text fragment as pdf.js reports it (PDF coord space, origin bottom-left). */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName: string;
}

export interface ParsedPage {
  width: number;
  height: number;
  items: TextItem[];
}

export interface ParsedResume {
  /** Full text in pdf.js reading order — the ATS's-eye view. */
  text: string;
  pages: ParsedPage[];
  /** Distinct font resource names referenced across the document. */
  fonts: string[];
  /** Number of embedded raster images (graphics-tax signal). */
  imageCount: number;
  /** False when the PDF has no extractable text (likely a scan). */
  hasTextLayer: boolean;
}
