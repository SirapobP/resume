export type SectionId = "summary" | "skills" | "experience" | "projects" | "education";

export interface VersionFilterable {
  enabled?: boolean;
  versions?: string[];
}

export interface TaggedTextItem extends VersionFilterable {
  text: string;
}

export type HighlightItem = string | TaggedTextItem;

export interface SectionConfig extends VersionFilterable {
  id: SectionId;
  title: string;
  placement?: "main" | "aside";
}

export interface VersionSectionOverride {
  id: SectionId;
  title?: string;
  enabled?: boolean;
  placement?: "main" | "aside";
}

export interface VersionConfig {
  id: string;
  label: string;
  output: string;
  title?: string;
  description?: string;
  sections?: VersionSectionOverride[];
}

export interface ConfigData {
  sections: SectionConfig[];
  versions?: VersionConfig[];
}

export interface ContactItem extends VersionFilterable {
  icon: string;
  alt: string;
  text: string;
  select_all?: boolean;
}

export interface ProfileData {
  name: string;
  title: string;
  location: string;
  contacts: ContactItem[];
}

export interface SummaryVariant extends VersionFilterable {
  label?: string;
  content: string;
}

export interface SummaryData {
  content: string;
  variants?: SummaryVariant[];
}

export interface SkillItem extends VersionFilterable {
  category: string;
  items: string;
}

export interface SkillsData {
  skills: SkillItem[];
}

export interface ExperienceItem extends VersionFilterable {
  role: string;
  company: string;
  period: string;
  location?: string;
  highlights: HighlightItem[];
}

export interface ExperienceData {
  experience: ExperienceItem[];
}

export interface ProjectItem extends VersionFilterable {
  name: string;
  period: string;
  repository?: string;
  highlights: HighlightItem[];
}

export interface ProjectsData {
  projects: ProjectItem[];
}

export interface EducationItem extends VersionFilterable {
  degree: string;
  institution: string;
  period: string;
  details: HighlightItem[];
}

export interface EducationData {
  education: EducationItem[];
}

export interface ResumeData {
  config: ConfigData;
  profile: ProfileData;
  summary: SummaryData;
  skills: SkillsData;
  experience: ExperienceData;
  projects: ProjectsData;
  education: EducationData;
}
