#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { parseResume, decodeBase64Pdf } from "./parse.js";
import { parsePosting } from "./jobPosting.js";
import { scoreResume } from "./score.js";

const server = new McpServer({ name: "resume-ats-mcp", version: "0.1.0" });

server.registerTool(
  "score_resume",
  {
    title: "Score resume for ATS readiness",
    description:
      "Scores a resume PDF against a job posting for ATS (Applicant Tracking System) readiness. " +
      "Returns an overall score (0-100), per-category scores, and prioritized, actionable findings " +
      "for format hygiene (single-column, standard headers, contact info, consistent dates, no icons), " +
      "exact job-title match, and keyword coverage. Designed to drive an iterative tailoring loop: " +
      "read `next_action`, apply the `fix` on each failing finding, recompile the PDF, and re-score " +
      "until `should_continue` is false.",
    inputSchema: {
      pdf_base64: z
        .string()
        .describe("The resume as a base64-encoded PDF (data-URL prefix optional)."),
      job_posting: z
        .string()
        .describe("The full job posting text. First line is treated as the job title."),
    },
  },
  async ({ pdf_base64, job_posting }) => {
    try {
      const parsed = await parseResume(decodeBase64Pdf(pdf_base64));
      const posting = parsePosting(job_posting);
      const result = scoreResume(parsed, posting);
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        isError: true,
        content: [{ type: "text", text: `Failed to score resume: ${message}` }],
      };
    }
  }
);

await server.connect(new StdioServerTransport());
