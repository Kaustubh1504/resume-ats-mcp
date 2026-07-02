import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseResume } from "../src/parse.js";
import { parsePosting } from "../src/jobPosting.js";
import { scoreResume } from "../src/score.js";
import type { Finding } from "../src/types.js";

const JOB_POSTING = `Senior Product Manager
We are hiring a Senior Product Manager to own our product roadmap.
Responsibilities: drive product roadmap, run A/B testing, manage stakeholder
relationships, and analyze data with SQL. You will lead cross-functional teams
using Agile methodologies. Strong stakeholder management and roadmap planning
skills required. Experience with A/B testing, SQL, and Agile is essential.
Product roadmap ownership and stakeholder management are core to this role.`;

function load(name: string) {
  return new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
}

async function scoreFixture(name: string) {
  const parsed = await parseResume(load(name));
  const posting = parsePosting(JOB_POSTING);
  return scoreResume(parsed, posting);
}

const byId = (findings: Finding[], id: string) => findings.find((f) => f.id === id)!;

describe("good resume", () => {
  it("scores well and has no critical failures", async () => {
    const result = await scoreFixture("good-resume.pdf");
    expect(result.score).toBeGreaterThan(70);
    const criticals = result.findings.filter(
      (f) => f.status === "fail" && f.severity === "critical"
    );
    expect(criticals).toEqual([]);
  });

  it("passes structural checks", async () => {
    const { findings } = await scoreFixture("good-resume.pdf");
    expect(byId(findings, "single_column_layout").status).toBe("pass");
    expect(byId(findings, "standard_section_headers").status).toBe("pass");
    expect(byId(findings, "contact_info_present").status).toBe("pass");
    expect(byId(findings, "consistent_dates").status).toBe("pass");
    expect(byId(findings, "exact_title_match").status).toBe("pass");
  });
});

describe("bad resume", () => {
  it("scores lower than the good resume", async () => {
    const good = await scoreFixture("good-resume.pdf");
    const bad = await scoreFixture("bad-resume.pdf");
    expect(bad.score).toBeLessThan(good.score);
    expect(bad.should_continue).toBe(true);
  });

  it("flags creative headers and title mismatch", async () => {
    const { findings } = await scoreFixture("bad-resume.pdf");
    expect(byId(findings, "standard_section_headers").status).toBe("fail");
    expect(byId(findings, "exact_title_match").status).toBe("fail");
  });

  it("flags mixed date formats", async () => {
    const { findings } = await scoreFixture("bad-resume.pdf");
    expect(byId(findings, "consistent_dates").status).toBe("fail");
  });
});

describe("determinism", () => {
  it("produces identical output for the same input", async () => {
    const a = await scoreFixture("good-resume.pdf");
    const b = await scoreFixture("good-resume.pdf");
    expect(a).toEqual(b);
  });
});

describe("findings shape", () => {
  it("every failing finding carries an actionable fix", async () => {
    const { findings } = await scoreFixture("bad-resume.pdf");
    for (const f of findings) {
      if (f.status === "fail") expect(f.fix.length).toBeGreaterThan(0);
    }
  });
});
