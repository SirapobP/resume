import { join } from "node:path";
import { renderCustomizerClientScript } from "./components/customizer-ui";
import { renderEducation } from "./components/education";
import { renderExperience } from "./components/experience";
import { renderHeader } from "./components/header";
import { renderProjects } from "./components/projects";
import { renderSkills } from "./components/skills";
import { renderSummary } from "./components/summary";
import { renderVersionNav } from "./components/version-nav";
import type { ResumeData, SectionConfig, VersionConfig } from "./types/resume";
import { escapeHtml } from "./utils/html";
import { loadResumeData } from "./utils/loader";
import {
  getExportBaseName,
  getVersions,
  resolveResumeForVersion,
} from "./utils/versions";

function renderSectionById(
  section: SectionConfig,
  data: ResumeData,
  interactive: boolean
): string {
  switch (section.id) {
    case "summary":
      return renderSummary(data.summary, section.title, interactive);
    case "skills":
      return renderSkills(data.skills, section.title, interactive);
    case "experience":
      return renderExperience(data.experience, section.title, interactive);
    case "projects":
      return renderProjects(data.projects, section.title, interactive);
    case "education":
      return renderEducation(data.education, section.title, interactive);
    default:
      return "";
  }
}

function toTitleCaseName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function sanitizeTitleLabel(label: string): string {
  return label.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
}

export async function buildResume(
  rootDir = process.cwd()
): Promise<VersionConfig[]> {
  const contentDir = join(rootDir, "content");
  const templatesDir = join(rootDir, "templates");

  console.log("Loading TOML content files...");
  const data = await loadResumeData(contentDir);
  const versions = getVersions(data.config);

  const [indexTemplate, customizeTemplate, customizerScript] = await Promise.all([
    Bun.file(join(templatesDir, "index.html")).text(),
    Bun.file(join(templatesDir, "customize.html")).text(),
    renderCustomizerClientScript(data),
  ]);

  const cleanName = toTitleCaseName(data.profile.name);
  const basePageTitle = `${escapeHtml(cleanName)} - Resume`;

  // 1. Build Static Public Pages for every configured version (index.html, sre.html, ...)
  const versionWrites = versions.map((version) => {
    const resolved = resolveResumeForVersion(data, version);

    const staticMainSections = resolved.config.sections
      .filter((s) => s.enabled !== false && s.placement !== "aside")
      .map((s) => renderSectionById(s, resolved, false))
      .join("\n");

    const staticAsideSections = resolved.config.sections
      .filter((s) => s.enabled !== false && s.placement === "aside")
      .map((s) => renderSectionById(s, resolved, false))
      .join("\n");

    const pageTitle =
      version.id === "default"
        ? basePageTitle
        : `${escapeHtml(cleanName)} - ${escapeHtml(sanitizeTitleLabel(version.label))} Resume`;

    const docxHref = `dist/${getExportBaseName(data.profile.name, version)}.docx`;
    const versionNav = renderVersionNav(versions, version.id, docxHref);

    // Always use a function replacement () => value so JS $1 / $& patterns are never corrupted
    const html = indexTemplate
      .replace("<!-- VERSION_NAV -->", () => versionNav)
      .replace("<!-- TITLE -->", () => pageTitle)
      .replace("<!-- HEADER -->", () => renderHeader(resolved.profile, false))
      .replace("<!-- MAIN_SECTIONS -->", () => staticMainSections)
      .replace("<!-- ASIDE_SECTIONS -->", () => staticAsideSections);

    return Bun.write(join(rootDir, version.output), html);
  });

  // 2. Build Interactive JD Tailoring Workbench (customize.html)
  const interactiveMainSections = data.config.sections
    .filter((s) => s.placement !== "aside")
    .map((s) => renderSectionById(s, data, true))
    .join("\n");

  const interactiveAsideSections = data.config.sections
    .filter((s) => s.placement === "aside")
    .map((s) => renderSectionById(s, data, true))
    .join("\n");

  const customizeHtml = customizeTemplate
    .replace("<!-- TITLE -->", () => basePageTitle)
    .replace("<!-- HEADER -->", () => renderHeader(data.profile, true))
    .replace("<!-- MAIN_SECTIONS -->", () => interactiveMainSections)
    .replace("<!-- ASIDE_SECTIONS -->", () => interactiveAsideSections)
    .replace("<!-- CUSTOMIZER_SCRIPT -->", () => customizerScript);

  await Promise.all([
    ...versionWrites,
    Bun.write(join(rootDir, "customize.html"), customizeHtml),
  ]);

  const builtFiles = [...versions.map((v) => v.output), "customize.html"];
  console.log(`Successfully compiled ${builtFiles.join(", ")}`);
  return versions;
}
