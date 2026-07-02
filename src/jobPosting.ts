/**
 * Deterministic title + keyword extraction from a raw job posting.
 * Determinism matters: the tailoring loop only converges if the same posting
 * always yields the same keyword target. No randomness, no external calls.
 */

const STOPWORDS = new Set([
  "the", "and", "for", "with", "you", "your", "our", "are", "will", "have", "has",
  "this", "that", "from", "who", "all", "can", "not", "but", "job", "role", "team",
  "work", "working", "years", "year", "including", "such", "into", "per", "using",
  "use", "used", "able", "across", "within", "their", "them", "they", "was", "were",
  "a", "an", "of", "to", "in", "on", "at", "as", "by", "or", "is", "be", "we", "us",
  "it", "if", "so", "up", "do", "than", "then", "when", "what", "which", "how",
  "experience", "skills", "requirements", "responsibilities", "qualifications",
  "preferred", "required", "must", "should", "plus", "etc", "ability", "strong",
  "excellent", "good", "great", "new", "help", "make", "build", "ensure", "drive",
  "company", "candidate", "candidates", "position", "opportunity", "looking",
  "join", "about", "more", "other", "well", "also", "may", "each", "any", "one",
  "core", "essential", "hiring", "own", "ownership", "hire", "seeking", "wanted",
]);

/** First non-empty, header-looking line is the title by convention. */
export function extractTitle(posting: string): string {
  for (const raw of posting.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length >= 2 && line.length <= 80) return line;
  }
  return "";
}

/**
 * Split into clauses on punctuation/newlines, each a sequence of raw words.
 * Bigrams are only formed within a clause, so phrases never cross a comma,
 * period, or line break (kills junk like "roadmap run" from "roadmap, run").
 */
function segments(text: string): string[][] {
  return text
    .toLowerCase()
    .split(/[.,;:!?()\[\]\/\n]+/)
    .map((seg) =>
      seg
        .replace(/[^a-z0-9+#\s-]/g, " ")
        .split(/\s+/)
        .map((t) => t.replace(/^[-]+|[-]+$/g, ""))
        .filter((t) => t.length >= 1 && t.length <= 30)
    )
    .filter((seg) => seg.length > 0);
}

function isContentWord(t: string): boolean {
  return t.length >= 2 && !STOPWORDS.has(t) && !/^\d+$/.test(t);
}

/**
 * Rank unigrams + bigrams by frequency; return up to `limit` keywords.
 * Skips the title line so the title check owns that signal separately.
 */
export function extractKeywords(posting: string, limit = 30): string[] {
  const body = posting.split(/\r?\n/).slice(1).join("\n") || posting;

  const freq = new Map<string, number>();
  const bump = (k: string, by = 1) => freq.set(k, (freq.get(k) ?? 0) + by);

  for (const seg of segments(body)) {
    for (let i = 0; i < seg.length; i++) {
      const w = seg[i];
      if (isContentWord(w)) bump(w);
      // Bigram only when the two words are truly adjacent (no dropped word
      // between them) and both carry meaning.
      const next = seg[i + 1];
      if (next && isContentWord(w) && isContentWord(next)) {
        bump(`${w} ${next}`, 2); // weight phrases higher — they're more specific
      }
    }
  }

  // Prefer a phrase over its component unigrams when the phrase is frequent.
  const ranked = [...freq.entries()]
    .filter(([k, c]) => (k.includes(" ") ? c >= 2 : c >= 1))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k]) => k);

  const chosen: string[] = [];
  const covered = new Set<string>();
  for (const k of ranked) {
    if (chosen.length >= limit) break;
    if (k.includes(" ")) {
      chosen.push(k);
      for (const part of k.split(" ")) covered.add(part);
    } else if (!covered.has(k)) {
      chosen.push(k);
    }
  }
  return chosen;
}

export interface ParsedPosting {
  title: string;
  keywords: string[];
}

export function parsePosting(posting: string): ParsedPosting {
  return { title: extractTitle(posting), keywords: extractKeywords(posting) };
}
