import type { Finding, ParsedResume } from "./types.js";
import type { ParsedPosting } from "./jobPosting.js";

const EMAIL = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;

const pass = (id: string, found: string, impact: string): Finding => ({
  id, severity: "info", status: "pass", found, fix: "", impact,
});

// ---------- Format checks (PDF-only) ----------

/** A scanned/image PDF has no extractable text — ATS gets nothing. */
export function checkTextLayer(r: ParsedResume): Finding {
  const impact = "ATS extract text from the PDF stream; a scanned image yields nothing searchable.";
  if (r.hasTextLayer) return pass("text_layer", "PDF has an extractable text layer.", impact);
  return {
    id: "text_layer", severity: "critical", status: "fail",
    found: "No extractable text found — this looks like a scanned or image-only PDF.",
    fix: "Export a text-based PDF from your word processor/LaTeX, not a scan or flattened image.",
    impact,
  };
}

/**
 * Detect a two-column layout by clustering item start-x positions.
 * Two columns => a mass of text starting in the right half at y-bands that
 * also carry left-half text. Single-column text nearly all starts near one x.
 */
export function checkSingleColumn(r: ParsedResume): Finding {
  const impact = "Two-column layouts scramble when ATS read top-to-bottom in a single stream.";
  let twoColumnPages = 0;

  for (const page of r.pages) {
    const items = page.items.filter((i) => i.str.trim().length > 0);
    if (items.length < 6) continue;
    const mid = page.width / 2;
    const leftYs: number[] = [];
    const rightYs: number[] = [];
    for (const i of items) {
      (i.x < mid ? leftYs : rightYs).push(i.y);
    }
    const rightRatio = rightYs.length / items.length;
    if (rightRatio < 0.15) continue; // almost everything is left-aligned

    // Do left and right blocks share vertical space (side-by-side, not stacked)?
    const overlap = leftYs.some((ly) =>
      rightYs.some((ry) => Math.abs(ly - ry) < 12)
    );
    if (rightRatio >= 0.15 && overlap) twoColumnPages++;
  }

  if (twoColumnPages === 0)
    return pass("single_column_layout", "Layout reads as a single column.", impact);
  return {
    id: "single_column_layout", severity: "critical", status: "fail",
    found: `Detected a multi-column layout on ${twoColumnPages} page(s): text blocks sit side-by-side and will interleave when read top-to-bottom.`,
    fix: "Convert to a single-column layout. Stack every section full-width, top to bottom.",
    impact,
  };
}

/** Contact info stranded in the header/footer band is ignored by most ATS. */
export function checkHeaderFooter(r: ParsedResume): Finding {
  const impact = "Most ATS ignore header/footer regions; contact info there disappears.";
  const hits: string[] = [];
  for (const page of r.pages) {
    const headerY = page.height * 0.92; // top 8%
    const footerY = page.height * 0.08; // bottom 8%
    for (const i of page.items) {
      const inBand = i.y >= headerY || i.y <= footerY;
      if (inBand && (EMAIL.test(i.str) || PHONE.test(i.str))) {
        hits.push(i.str.trim());
      }
    }
  }
  if (hits.length === 0)
    return pass("no_header_footer", "No contact info found in header/footer regions.", impact);
  return {
    id: "no_header_footer", severity: "critical", status: "fail",
    found: `Contact details appear in the page header/footer region: ${[...new Set(hits)].join(", ")}.`,
    fix: "Move name, email, and phone into the main body of the document (top of page one), not the PDF header/footer.",
    impact,
  };
}

/** Email + phone must be present in the extractable body text. */
export function checkContactInfo(r: ParsedResume): Finding {
  const impact = "If recruiters can't parse contact info, a matched resume still can't be actioned.";
  const hasEmail = EMAIL.test(r.text);
  const hasPhone = PHONE.test(r.text);
  if (hasEmail && hasPhone)
    return pass("contact_info_present", "Email and phone number found in the body text.", impact);
  const missing = [!hasEmail && "email", !hasPhone && "phone number"].filter(Boolean);
  return {
    id: "contact_info_present", severity: "critical", status: "fail",
    found: `Missing from parseable body text: ${missing.join(" and ")}.`,
    fix: `Add your ${missing.join(" and ")} as plain text near the top of the resume body.`,
    impact,
  };
}

const STANDARD_HEADERS = [
  { canonical: "Work Experience", aliases: ["work experience", "experience", "employment", "professional experience"] },
  { canonical: "Education", aliases: ["education", "academic"] },
  { canonical: "Skills", aliases: ["skills", "technical skills", "core competencies"] },
];

/** Require standard section headers; creative names get dumped in unsearched fields. */
export function checkSectionHeaders(r: ParsedResume): Finding {
  const impact = "Non-standard headers ('My Journey', 'Toolkit') land in a miscellaneous field nobody searches.";
  const lower = r.text.toLowerCase();
  const missing = STANDARD_HEADERS.filter(
    (h) => !h.aliases.some((a) => lower.includes(a))
  ).map((h) => h.canonical);

  if (missing.length === 0)
    return pass("standard_section_headers", "Found standard section headers (Work Experience, Education, Skills).", impact);
  return {
    id: "standard_section_headers", severity: "warning", status: "fail",
    found: `Could not find standard header(s): ${missing.join(", ")}. Creative section names don't map to fields recruiters search.`,
    fix: `Rename your section headers to the standard terms: ${missing.join(", ")}.`,
    impact,
  };
}

// Emoji, dingbats, arrows, and private-use-area glyphs (where icon fonts live).
const ICON_RE = /[←-⇿⌀-➿⬀-⯿-]|[\u{1F000}-\u{1FAFF}]/u;

/** Icons/emojis parse as noise or vanish. */
export function checkIconsGlyphs(r: ParsedResume): Finding {
  const impact = "That phone icon becomes U+260E or a blank; contact info turns into noise.";
  const bad = [...r.text].filter((ch) => ICON_RE.test(ch));
  if (bad.length === 0)
    return pass("no_icons_glyphs", "No icon/emoji/decorative glyphs detected in the text.", impact);
  const sample = [...new Set(bad)].slice(0, 8).join(" ");
  return {
    id: "no_icons_glyphs", severity: "warning", status: "fail",
    found: `Found ${bad.length} decorative/icon glyph(s) in the text (e.g. ${sample}).`,
    fix: "Remove all icons, emojis, and decorative symbols. Use plain text labels instead (e.g. 'Phone:' not a phone icon).",
    impact,
  };
}

const MONTHS = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const DATE_PATTERNS: { name: string; re: RegExp }[] = [
  { name: "Month YYYY", re: new RegExp(`\\b${MONTHS}\\.?\\s+\\d{4}\\b`, "i") },
  { name: "MM/YYYY", re: /\b(0?[1-9]|1[0-2])\/\d{4}\b/ },
  { name: "YYYY-MM", re: /\b\d{4}-(0?[1-9]|1[0-2])\b/ },
  { name: "Month 'YY", re: new RegExp(`\\b${MONTHS}\\.?\\s+'\\d{2}\\b`, "i") },
];

/** Mixed date formats make ATS miscalculate total experience. */
export function checkDateConsistency(r: ParsedResume): Finding {
  const impact = "Mixed date formats cause ATS to miscalculate total years of experience.";
  const found = new Set<string>();
  for (const p of DATE_PATTERNS) if (p.re.test(r.text)) found.add(p.name);

  if (found.size <= 1)
    return pass("consistent_dates", `Date formatting is consistent${found.size ? ` (${[...found][0]})` : ""}.`, impact);
  return {
    id: "consistent_dates", severity: "warning", status: "fail",
    found: `Multiple date formats detected: ${[...found].join(", ")}.`,
    fix: "Pick one date format everywhere. 'Month YYYY' (e.g. 'Jan 2020 - Mar 2023') parses most reliably.",
    impact,
  };
}

// ---------- Content checks (job-posting-dependent) ----------

/** Exact job-title match in the header/summary — the 10.6x callback finding. */
export function checkTitleMatch(r: ParsedResume, posting: ParsedPosting): Finding {
  const impact = "Resumes matching the exact posted title got callbacks at 10.6x the rate of those that didn't.";
  const title = posting.title.trim();
  if (!title)
    return pass("exact_title_match", "No title line detected in the job posting; skipped.", impact);

  // Look only near the top — the header/summary region.
  const head = r.text.split(/\n/).slice(0, 6).join("\n").toLowerCase();
  if (head.includes(title.toLowerCase()))
    return pass("exact_title_match", `Resume header contains the exact posted title "${title}".`, impact);
  return {
    id: "exact_title_match", severity: "critical", status: "fail",
    found: `The exact posted title "${title}" does not appear near the top of the resume.`,
    fix: `Put the exact string "${title}" in your header or summary — not a synonym or variation.`,
    impact,
  };
}

// Pass when the resume covers this fraction of the posting's keywords.
const COVERAGE_PASS = 0.7;

/**
 * Keyword coverage against the posting. Scored by coverage *ratio* (graded),
 * not the raw 25-35 count — for a specific posting, covering its terms is the
 * signal that matters, and a graded score keeps the tailoring loop stable.
 * The 25-35 sweet spot still gates the stuffing warning.
 */
export function checkKeywords(r: ParsedResume, posting: ParsedPosting): Finding {
  const impact = "Below 25 role keywords you don't surface in searches; above 35 you trip stuffing detectors.";
  const resumeLower = r.text.toLowerCase();
  const present: string[] = [];
  const missing: string[] = [];
  for (const kw of posting.keywords) {
    (resumeLower.includes(kw) ? present : missing).push(kw);
  }
  const total = posting.keywords.length;
  const matched = present.length;
  const coverage = total === 0 ? 1 : matched / total;

  if (matched > 35) {
    return {
      id: "keyword_coverage", severity: "warning", status: "fail", partial: 0.6,
      found: `${matched} posting keywords present — above the 35 ceiling, which can trip keyword-stuffing detectors.`,
      fix: "Trim to the 25-35 most relevant terms; remove forced or repeated keywords that don't read naturally.",
      impact,
    };
  }

  if (coverage >= COVERAGE_PASS) {
    return {
      id: "keyword_coverage", severity: "info", status: "pass", partial: coverage,
      found: `Resume covers ${matched}/${total} of the posting's keywords (${Math.round(coverage * 100)}%).`,
      fix: "", impact,
    };
  }

  const suggest = missing.slice(0, 15);
  return {
    id: "keyword_coverage", severity: "critical", status: "fail", partial: coverage,
    found: `Resume covers only ${matched}/${total} posting keywords (${Math.round(coverage * 100)}%). Missing high-value terms: ${suggest.join(", ")}.`,
    fix: `Naturally weave these exact terms from the posting into your bullets (don't force them): ${suggest.join(", ")}.`,
    impact,
  };
}

export function runChecks(r: ParsedResume, posting: ParsedPosting): Finding[] {
  return [
    checkTextLayer(r),
    checkSingleColumn(r),
    checkHeaderFooter(r),
    checkContactInfo(r),
    checkSectionHeaders(r),
    checkIconsGlyphs(r),
    checkDateConsistency(r),
    checkTitleMatch(r, posting),
    checkKeywords(r, posting),
  ];
}
