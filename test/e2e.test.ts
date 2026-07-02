import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const JOB_POSTING = `Senior Product Manager
Own the product roadmap, run A/B testing, manage stakeholder relationships,
analyze data with SQL, lead cross-functional teams using Agile methodologies.`;

describe("MCP server over stdio", () => {
  it("lists the tool and scores a resume end-to-end", async () => {
    const transport = new StdioClientTransport({
      command: "node",
      args: [new URL("../dist/index.js", import.meta.url).pathname],
    });
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(transport);

    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name)).toContain("score_resume");

    const pdf = readFileSync(new URL("./fixtures/good-resume.pdf", import.meta.url));
    const res = await client.callTool({
      name: "score_resume",
      arguments: { pdf_base64: pdf.toString("base64"), job_posting: JOB_POSTING },
    });

    const text = (res.content as any[])[0].text as string;
    const result = JSON.parse(text);
    expect(result.score).toBeGreaterThan(70);
    expect(result).toHaveProperty("should_continue");
    expect(result).toHaveProperty("next_action");
    expect(Array.isArray(result.findings)).toBe(true);

    await client.close();
  }, 20000);
});
