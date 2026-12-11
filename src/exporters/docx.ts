import { deflateRawSync } from "node:zlib";
import type { ResumeData, SectionConfig } from "../types/resume";
import { getHighlightText } from "../utils/versions";

// ============================================================================
// Minimal Zero-Dependency ZIP Writer (Standard PKZIP, Deflate)
// ============================================================================

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(entries: { name: string; content: string }[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawBuf = Buffer.from(entry.content, "utf8");
    const compBuf = deflateRawSync(rawBuf);
    const checksum = crc32(rawBuf);

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // compression: deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compBuf);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0, 14); // mod date
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compBuf.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

// ============================================================================
// XML & Inline Markdown -> WordprocessingML Helpers
// ============================================================================

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  underline?: boolean;
  color?: string;
  sizeHalfPt?: number; // Word w:sz is in half-points (e.g. 19 = 9.5pt)
  font?: string;
}

class DocxBuilder {
  private paragraphs: string[] = [];
  private links: { id: string; url: string }[] = [];
  private nextLinkNum = 1;

  // A4 page: 210mm x 297mm = 11906 x 16838 twips
  // Left/right margin: 680 twips (~12mm) -> content width = 10546 twips
  private readonly contentWidthTwips = 10546;

  private registerLink(url: string): string {
    const id = `rIdLink${this.nextLinkNum++}`;
    this.links.push({ id, url });
    return id;
  }

  private renderRun(text: string, style: RunStyle = {}): string {
    if (!text) return "";
    // Strict ISO/IEC 29500 CT_RPr element order:
    // rFonts -> b -> i -> color -> sz -> szCs -> u
    const rPr: string[] = [];
    const font = style.code ? "Consolas" : style.font ?? "Calibri";
    rPr.push(`<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>`);
    if (style.bold) rPr.push("<w:b/><w:bCs/>");
    if (style.italic) rPr.push("<w:i/><w:iCs/>");
    if (style.color) rPr.push(`<w:color w:val="${style.color}"/>`);
    const sz = style.sizeHalfPt ?? (style.code ? 17 : 18);
    rPr.push(`<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`);
    if (style.underline) rPr.push('<w:u w:val="single"/>');
    return `<w:r><w:rPr>${rPr.join("")}</w:rPr><w:t xml:space="preserve">${xmlEscape(
      text
    )}</w:t></w:r>`;
  }

  private renderHyperlink(
    label: string,
    url: string,
    baseStyle: RunStyle = {}
  ): string {
    const rId = this.registerLink(url);
    const run = this.renderRun(label, {
      ...baseStyle,
      color: "1D4ED8",
      underline: true,
    });
    return `<w:hyperlink r:id="${rId}" w:history="1">${run}</w:hyperlink>`;
  }

  /**
   * Parses inline Markdown (`code`, [label](url), ***bold italic***, **bold**, *italic*)
   * into clean WordprocessingML runs and hyperlinks.
   */
  private renderInlineMarkdown(text: string, baseStyle: RunStyle = {}): string {
    if (!text) return "";
    const tokenRe =
      /`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)|\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)(?<!\s)\*/g;

    let out = "";
    let lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = tokenRe.exec(text)) !== null) {
      if (m.index > lastIndex) {
        out += this.renderRun(text.slice(lastIndex, m.index), baseStyle);
      }
      if (m[1] !== undefined) {
        out += this.renderRun(m[1], { ...baseStyle, code: true });
      } else if (m[2] !== undefined && m[3] !== undefined) {
        out += this.renderHyperlink(m[2], m[3], baseStyle);
      } else if (m[4] !== undefined) {
        out += this.renderRun(m[4], { ...baseStyle, bold: true, italic: true });
      } else if (m[5] !== undefined || m[6] !== undefined) {
        const inner = m[5] ?? m[6];
        // Allow inline code inside bold like **`gosec`**
        out += this.renderInlineMarkdown(inner, { ...baseStyle, bold: true });
      } else if (m[7] !== undefined) {
        out += this.renderRun(m[7], { ...baseStyle, italic: true });
      }
      lastIndex = tokenRe.lastIndex;
    }

    if (lastIndex < text.length) {
      out += this.renderRun(text.slice(lastIndex), baseStyle);
    }
    return out;
  }

  addParagraph(
    runsXml: string,
    opts: {
      spaceBefore?: number;
      spaceAfter?: number;
      line?: number;
      borderBottom?: { color: string; sz: number };
      bullet?: boolean;
      indentLeft?: number;
      rightTab?: boolean;
      keepNext?: boolean;
    } = {}
  ): void {
    const pPr: string[] = [];
    if (opts.keepNext) pPr.push("<w:keepNext/>");
    pPr.push("<w:keepLines/>");

    if (opts.bullet) {
      pPr.push(
        '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
      );
    }

    if (opts.borderBottom) {
      pPr.push(
        `<w:pBdr><w:bottom w:val="single" w:sz="${opts.borderBottom.sz}" w:space="2" w:color="${opts.borderBottom.color}"/></w:pBdr>`
      );
    }

    if (opts.rightTab) {
      pPr.push(
        `<w:tabs><w:tab w:val="right" w:pos="${this.contentWidthTwips}"/></w:tabs>`
      );
    }

    const before = opts.spaceBefore ?? 0;
    const after = opts.spaceAfter ?? 35;
    const line = opts.line ?? 225; // ~1.05–1.12x line spacing in 240ths of a line
    pPr.push(
      `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`
    );

    if (opts.indentLeft && !opts.bullet) {
      pPr.push(`<w:ind w:left="${opts.indentLeft}"/>`);
    }

    this.paragraphs.push(`<w:p><w:pPr>${pPr.join("")}</w:pPr>${runsXml}</w:p>`);
  }

  addHeader(data: ResumeData): void {
    // Name (17pt bold)
    this.addParagraph(
      this.renderRun(data.profile.name, {
        bold: true,
        sizeHalfPt: 34,
        color: "111827",
      }),
      { spaceBefore: 0, spaceAfter: 20, line: 220, keepNext: true }
    );

    // Title & Location on one compact line
    this.addParagraph(
      this.renderInlineMarkdown(data.profile.title, {
        bold: true,
        sizeHalfPt: 20,
        color: "374151",
      }) +
        this.renderRun("  |  ", { sizeHalfPt: 18, color: "9CA3AF" }) +
        this.renderInlineMarkdown(data.profile.location, {
          sizeHalfPt: 18,
          color: "4B5563",
        }),
      { spaceBefore: 0, spaceAfter: 40, line: 220, keepNext: true }
    );

    // Contacts line separated by "  |  " (zero images/icons, 100% ATS-readable)
    const contacts = data.profile.contacts.filter((c) => c.enabled !== false);
    const contactRuns = contacts
      .map((c) => {
        const needsLabel =
          c.alt.toLowerCase() !== "email" && c.alt.toLowerCase() !== "phone";
        const prefix = needsLabel
          ? this.renderRun(`${c.alt}: `, {
              bold: true,
              sizeHalfPt: 18,
              color: "374151",
            })
          : "";
        return (
          prefix +
          this.renderInlineMarkdown(c.text, {
            sizeHalfPt: 18,
            color: "1F2937",
          })
        );
      })
      .join(this.renderRun("  |  ", { sizeHalfPt: 18, color: "9CA3AF" }));

    this.addParagraph(contactRuns, {
      spaceBefore: 0,
      spaceAfter: 90,
      line: 220,
      borderBottom: { color: "4B5563", sz: 8 },
    });
  }

  addSectionHeading(title: string): void {
    this.addParagraph(
      this.renderInlineMarkdown(title, {
        bold: true,
        sizeHalfPt: 22,
        color: "111827",
      }),
      {
        spaceBefore: 100,
        spaceAfter: 50,
        line: 220,
        borderBottom: { color: "9CA3AF", sz: 6 },
        keepNext: true,
      }
    );
  }

  addSection(section: SectionConfig, data: ResumeData): void {
    if (section.enabled === false) return;

    switch (section.id) {
      case "summary": {
        this.addSectionHeading(section.title);
        const lines = data.summary.content
          .trim()
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        this.addParagraph(
          this.renderInlineMarkdown(lines.join(" "), {
            sizeHalfPt: 18,
            color: "111827",
          }),
          { spaceBefore: 0, spaceAfter: 40, line: 230 }
        );
        break;
      }

      case "skills": {
        this.addSectionHeading(section.title);
        const skills = data.skills.skills.filter((s) => s.enabled !== false);
        for (const s of skills) {
          const runs =
            this.renderInlineMarkdown(`${s.category}: `, {
              bold: true,
              sizeHalfPt: 18,
              color: "111827",
            }) +
            this.renderInlineMarkdown(s.items, {
              sizeHalfPt: 18,
              color: "1F2937",
            });
          this.addParagraph(runs, {
            bullet: true,
            spaceBefore: 0,
            spaceAfter: 20,
            line: 225,
          });
        }
        break;
      }

      case "experience": {
        this.addSectionHeading(section.title);
        const exps = data.experience.experience.filter(
          (e) => e.enabled !== false
        );
        exps.forEach((exp, idx) => {
          const headerRuns =
            this.renderInlineMarkdown(exp.role, {
              bold: true,
              sizeHalfPt: 19,
              color: "111827",
            }) +
            this.renderRun(" - ", { sizeHalfPt: 18, color: "4B5563" }) +
            this.renderInlineMarkdown(exp.company, {
              bold: true,
              sizeHalfPt: 18,
              color: "374151",
            }) +
            "<w:r><w:tab/></w:r>" +
            this.renderInlineMarkdown(exp.period, {
              bold: true,
              sizeHalfPt: 18,
              color: "374151",
            });

          this.addParagraph(headerRuns, {
            spaceBefore: idx === 0 ? 0 : 70,
            spaceAfter: exp.location ? 10 : 25,
            line: 220,
            rightTab: true,
            keepNext: true,
          });

          if (exp.location) {
            this.addParagraph(
              this.renderInlineMarkdown(exp.location, {
                italic: true,
                sizeHalfPt: 16,
                color: "6B7280",
              }),
              { spaceBefore: 0, spaceAfter: 25, line: 215, keepNext: true }
            );
          }

          for (const h of exp.highlights) {
            this.addParagraph(
              this.renderInlineMarkdown(getHighlightText(h), {
                sizeHalfPt: 18,
                color: "111827",
              }),
              {
                bullet: true,
                spaceBefore: 0,
                spaceAfter: 20,
                line: 225,
              }
            );
          }
        });
        break;
      }

      case "projects": {
        this.addSectionHeading(section.title);
        const projs = data.projects.projects.filter((p) => p.enabled !== false);
        projs.forEach((proj, idx) => {
          const headerRuns =
            this.renderInlineMarkdown(proj.name, {
              bold: true,
              sizeHalfPt: 19,
              color: "111827",
            }) +
            "<w:r><w:tab/></w:r>" +
            this.renderInlineMarkdown(proj.period, {
              sizeHalfPt: 18,
              color: "374151",
            });

          this.addParagraph(headerRuns, {
            spaceBefore: idx === 0 ? 0 : 70,
            spaceAfter: 25,
            line: 220,
            rightTab: true,
            keepNext: true,
          });

          for (const h of proj.highlights) {
            this.addParagraph(
              this.renderInlineMarkdown(getHighlightText(h), {
                sizeHalfPt: 18,
                color: "111827",
              }),
              {
                bullet: true,
                spaceBefore: 0,
                spaceAfter: 20,
                line: 225,
              }
            );
          }

          if (proj.repository) {
            const repoMd = proj.repository.includes("](")
              ? proj.repository
              : `[${proj.repository}](${proj.repository})`;
            const repoRuns =
              this.renderRun("Repository: ", {
                bold: true,
                sizeHalfPt: 17,
                color: "374151",
              }) +
              this.renderInlineMarkdown(repoMd, {
                sizeHalfPt: 17,
                color: "1F2937",
              });
            this.addParagraph(repoRuns, {
              indentLeft: 320,
              spaceBefore: 0,
              spaceAfter: 25,
              line: 215,
            });
          }
        });
        break;
      }

      case "education": {
        this.addSectionHeading(section.title);
        const edus = data.education.education.filter(
          (ed) => ed.enabled !== false
        );
        edus.forEach((ed, idx) => {
          const headerRuns =
            this.renderInlineMarkdown(`${ed.degree}, ${ed.institution}`, {
              bold: true,
              sizeHalfPt: 19,
              color: "111827",
            }) +
            "<w:r><w:tab/></w:r>" +
            this.renderInlineMarkdown(ed.period, {
              sizeHalfPt: 18,
              color: "374151",
            });

          this.addParagraph(headerRuns, {
            spaceBefore: idx === 0 ? 0 : 60,
            spaceAfter: 20,
            line: 220,
            rightTab: true,
            keepNext: true,
          });

          for (const d of ed.details) {
            this.addParagraph(
              this.renderInlineMarkdown(getHighlightText(d), {
                sizeHalfPt: 18,
                color: "111827",
              }),
              {
                bullet: true,
                spaceBefore: 0,
                spaceAfter: 15,
                line: 220,
              }
            );
          }
        });
        break;
      }
    }
  }

  build(title: string, author: string): Buffer {
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${this.paragraphs.join("\n    ")}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="460" w:right="680" w:bottom="460" w:left="680" w:header="360" w:footer="360" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

    const linkRels = this.links
      .map(
        (l) =>
          `  <Relationship Id="${l.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEscape(
            l.url
          )}" TargetMode="External"/>`
      )
      .join("\n");

    const documentRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>
${linkRels}
</Relationships>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="18"/>
        <w:szCs w:val="18"/>
        <w:lang w:val="en-US"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
</w:styles>`;

    const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:zoom w:percent="100"/>
  <w:defaultTabStop w:val="720"/>
</w:settings>`;

    const fontTableXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:font w:name="Calibri">
    <w:charset w:val="00"/>
    <w:family w:val="swiss"/>
    <w:pitch w:val="variable"/>
  </w:font>
  <w:font w:name="Consolas">
    <w:charset w:val="00"/>
    <w:family w:val="modern"/>
    <w:pitch w:val="fixed"/>
  </w:font>
</w:fonts>`;

    const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
      <w:pPr>
        <w:ind w:left="320" w:hanging="180"/>
      </w:pPr>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="18"/>
      </w:rPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1">
    <w:abstractNumId w:val="0"/>
  </w:num>
</w:numbering>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

    const corePropsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
                   xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${xmlEscape(title)}</dc:title>
  <dc:creator>${xmlEscape(author)}</dc:creator>
</cp:coreProperties>`;

    const appPropsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Microsoft Office Word</Application>
  <Pages>1</Pages>
</Properties>`;

    return createZip([
      { name: "[Content_Types].xml", content: contentTypesXml },
      { name: "_rels/.rels", content: rootRelsXml },
      { name: "docProps/core.xml", content: corePropsXml },
      { name: "docProps/app.xml", content: appPropsXml },
      { name: "word/document.xml", content: documentXml },
      { name: "word/_rels/document.xml.rels", content: documentRelsXml },
      { name: "word/styles.xml", content: stylesXml },
      { name: "word/numbering.xml", content: numberingXml },
      { name: "word/settings.xml", content: settingsXml },
      { name: "word/fontTable.xml", content: fontTableXml },
    ]);
  }
}

/**
 * Generates an ATS-native, single-column A4 .docx buffer directly from resolved ResumeData.
 */
export function generateResumeDocx(data: ResumeData, docTitle: string): Buffer {
  const builder = new DocxBuilder();
  builder.addHeader(data);

  const mainSections = data.config.sections.filter(
    (s) => s.enabled !== false && s.placement !== "aside"
  );
  const asideSections = data.config.sections.filter(
    (s) => s.enabled !== false && s.placement === "aside"
  );

  for (const sec of [...mainSections, ...asideSections]) {
    builder.addSection(sec, data);
  }

  return builder.build(docTitle, data.profile.name);
}
