import type { VersionConfig } from "../types/resume";
import { escapeAttr, escapeHtml } from "../utils/html";

/**
 * Renders a subtle, print-hidden navigation bar for switching between
 * compiled resume versions, downloading the ATS DOCX, printing to PDF,
 * or opening the Tailoring Studio.
 */
export function renderVersionNav(
  versions: VersionConfig[],
  activeVersionId: string,
  docxHref?: string
): string {
  const versionLinks = versions
    .map((v) => {
      const isActive = v.id === activeVersionId;
      const cls = isActive
        ? "bg-slate-900 text-white font-semibold shadow-xs"
        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium";
      const ariaCurrent = isActive ? ' aria-current="page"' : "";
      const titleAttr = v.description ? ` title="${escapeAttr(v.description)}"` : "";
      return `                    <a
                        href="${escapeAttr(v.output)}"
                        class="px-3 py-1.5 rounded-md text-xs transition-colors whitespace-nowrap ${cls}"${ariaCurrent}${titleAttr}
                    >
                        ${escapeHtml(v.label)}
                    </a>`;
    })
    .join("\n");

  const docxButton = docxHref
    ? `                <a
                    href="${escapeAttr(docxHref)}"
                    download
                    title="Download ATS-friendly Microsoft Word (.docx) version"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition-colors whitespace-nowrap"
                >
                    Download DOCX
                </a>\n`
    : "";

  return `        <nav
            aria-label="Resume versions"
            class="print:hidden mx-auto mt-3 px-3 py-2 bg-white/95 backdrop-blur border border-slate-200/90 shadow-sm rounded-lg flex flex-wrap items-center justify-between gap-2"
            style="width: 80vw"
        >
            <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1.5">
                    Version
                </span>
${versionLinks}
            </div>
            <div class="flex flex-wrap items-center gap-2">
${docxButton}                <a
                    href="customize.html"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 transition-colors whitespace-nowrap"
                >
                    Tailor in Studio
                </a>
                <button
                    type="button"
                    onclick="window.print()"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
                >
                    Print / PDF
                </button>
            </div>
        </nav>`;
}
