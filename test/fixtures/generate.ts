import PDFDocument from "pdfkit";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

function build(fn: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    fn(doc);
    doc.end();
  });
}

/** Clean, ATS-friendly: single column, standard headers, Month-Year dates, no icons. */
async function goodResume() {
  return build((doc) => {
    doc.fontSize(18).text("Jane Doe");
    doc.fontSize(11).text("Senior Product Manager");
    doc.text("jane.doe@email.com | 555-123-4567 | San Francisco, CA");
    doc.moveDown();
    doc.fontSize(14).text("Work Experience");
    doc.fontSize(11).text("Senior Product Manager, Acme Corp");
    doc.text("Jan 2020 - Mar 2023");
    doc.text("Owned the product roadmap and roadmap planning across cross-functional teams.");
    doc.text("Led stakeholder management, managing stakeholder relationships across 4 teams.");
    doc.text("Ran A/B testing programs and analyzed data with SQL using Agile methodologies.");
    doc.moveDown();
    doc.fontSize(14).text("Education");
    doc.fontSize(11).text("B.S. Computer Science, State University");
    doc.text("Sep 2012 - May 2016");
    doc.moveDown();
    doc.fontSize(14).text("Skills");
    doc.text("Product roadmap, roadmap planning, A/B testing, SQL, analyze data,");
    doc.text("stakeholder management, cross-functional teams, Agile methodologies");
  });
}

/** ATS-hostile: two columns, creative headers, mixed dates, an icon glyph. */
async function badResume() {
  return build((doc) => {
    // Header with a phone icon glyph (☎ U+260E) and creative title.
    doc.fontSize(18).text("John Smith");
    doc.fontSize(11).text("Head of Product Strategy");
    doc.text("☎ 555-987-6543  ✉ john@email.com");
    doc.moveDown();

    // Two side-by-side columns via absolute x positions.
    const top = doc.y;
    doc.fontSize(14).text("My Journey", 50, top);
    doc.fontSize(11).text("Product Lead, Globex", 50);
    doc.text("January '19 - 2021-06");
    doc.text("Owned strategy and vision.");

    doc.fontSize(14).text("Toolkit", 320, top);
    doc.fontSize(11).text("Figma, Jira, Notion", 320);
    doc.text("Analytics, Wireframing");
  });
}

const good = await goodResume();
const bad = await badResume();
writeFileSync(join(here, "good-resume.pdf"), good);
writeFileSync(join(here, "bad-resume.pdf"), bad);
console.log(`good-resume.pdf: ${good.length} bytes`);
console.log(`bad-resume.pdf:  ${bad.length} bytes`);
