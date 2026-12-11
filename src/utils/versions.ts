import type {
  ConfigData,
  HighlightItem,
  ResumeData,
  SectionConfig,
  SummaryData,
  VersionConfig,
  VersionFilterable,
} from "../types/resume";

export const DEFAULT_VERSION: VersionConfig = {
  id: "default",
  label: "General",
  output: "index.html",
};

function toFileSlug(text: string): string {
  return text
    .trim()
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function toTitleCaseSlug(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join("_");
}

/**
 * Returns the canonical ATS-safe base filename (without extension) for a given version,
 * e.g. "Sirapob_Phasut_Resume" or "Sirapob_Phasut_Platform_SRE_Resume".
 */
export function getExportBaseName(
  profileName: string,
  version: VersionConfig
): string {
  const nameSlug = toTitleCaseSlug(profileName);
  return version.id === "default"
    ? `${nameSlug}_Resume`
    : `${nameSlug}_${toFileSlug(version.label)}_Resume`;
}

/**
 * Returns the configured list of resume versions, falling back to a single
 * default version targeting index.html when none are specified in config.toml.
 */
export function getVersions(config: ConfigData): VersionConfig[] {
  if (Array.isArray(config.versions) && config.versions.length > 0) {
    return config.versions;
  }
  return [DEFAULT_VERSION];
}

/**
 * Determines whether a TOML entry should appear in the given resume version.
 * - `enabled = false` always hides the item from static builds (still toggleable in studio).
 * - `versions = [...]` restricts the item to only the listed version IDs.
 * - Omitting `versions` includes the item in all versions.
 */
export function matchesVersion(
  item: VersionFilterable,
  versionId: string
): boolean {
  if (item.enabled === false) {
    return false;
  }
  if (Array.isArray(item.versions) && item.versions.length > 0) {
    return item.versions.includes(versionId);
  }
  return true;
}

export function getHighlightText(item: HighlightItem): string {
  return typeof item === "string" ? item : item.text;
}

export function matchesHighlightVersion(
  item: HighlightItem,
  versionId: string
): boolean {
  if (typeof item === "string") {
    return true;
  }
  return matchesVersion(item, versionId);
}

/**
 * Resolves the active summary markdown content for a given version.
 * Matches the first enabled variant in `summary.variants` whose `versions` includes `versionId`,
 * falling back to `summary.content`.
 */
export function resolveSummaryContent(
  summary: SummaryData,
  versionId: string
): string {
  if (Array.isArray(summary.variants)) {
    const matched = summary.variants.find(
      (variant) =>
        variant.enabled !== false &&
        Array.isArray(variant.versions) &&
        variant.versions.includes(versionId)
    );
    if (matched) {
      return matched.content;
    }
  }
  return summary.content;
}

/**
 * Resolves section ordering, visibility, titles, and placement for a specific version.
 */
export function resolveSectionsForVersion(
  config: ConfigData,
  version: VersionConfig
): SectionConfig[] {
  const baseById = new Map<string, SectionConfig>();
  for (const section of config.sections) {
    baseById.set(section.id, section);
  }

  if (Array.isArray(version.sections) && version.sections.length > 0) {
    const resolved: SectionConfig[] = [];
    const seen = new Set<string>();

    for (const override of version.sections) {
      const base = baseById.get(override.id);
      if (!base) continue;
      seen.add(override.id);
      resolved.push({
        ...base,
        ...override,
        enabled:
          override.enabled !== undefined
            ? override.enabled
            : matchesVersion(base, version.id),
      });
    }

    for (const section of config.sections) {
      if (!seen.has(section.id)) {
        resolved.push({
          ...section,
          enabled: matchesVersion(section, version.id),
        });
      }
    }

    return resolved;
  }

  return config.sections.map((section) => ({
    ...section,
    enabled: matchesVersion(section, version.id),
  }));
}

/**
 * Produces a filtered, version-specific ResumeData snapshot for static HTML rendering.
 */
export function resolveResumeForVersion(
  data: ResumeData,
  version: VersionConfig
): ResumeData {
  const versionId = version.id;

  return {
    config: {
      ...data.config,
      sections: resolveSectionsForVersion(data.config, version),
    },
    profile: {
      ...data.profile,
      title: version.title ?? data.profile.title,
      contacts: data.profile.contacts
        .filter((c) => matchesVersion(c, versionId))
        .map((c) => ({ ...c, enabled: true })),
    },
    summary: {
      ...data.summary,
      content: resolveSummaryContent(data.summary, versionId),
    },
    skills: {
      skills: data.skills.skills
        .filter((s) => matchesVersion(s, versionId))
        .map((s) => ({ ...s, enabled: true })),
    },
    experience: {
      experience: data.experience.experience
        .filter((e) => matchesVersion(e, versionId))
        .map((e) => ({
          ...e,
          enabled: true,
          highlights: e.highlights
            .filter((h) => matchesHighlightVersion(h, versionId))
            .map(getHighlightText),
        })),
    },
    projects: {
      projects: data.projects.projects
        .filter((p) => matchesVersion(p, versionId))
        .map((p) => ({
          ...p,
          enabled: true,
          highlights: p.highlights
            .filter((h) => matchesHighlightVersion(h, versionId))
            .map(getHighlightText),
        })),
    },
    education: {
      education: data.education.education
        .filter((ed) => matchesVersion(ed, versionId))
        .map((ed) => ({
          ...ed,
          enabled: true,
          details: ed.details
            .filter((d) => matchesHighlightVersion(d, versionId))
            .map(getHighlightText),
        })),
    },
  };
}
