import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { generateResumeDocx } from "./exporters/docx";
import { loadResumeData } from "./utils/loader";
import {
  getExportBaseName,
  getVersions,
  resolveResumeForVersion,
} from "./utils/versions";

async function convertDocxToPdfWithWord(
  conversions: { docxPath: string; pdfPath: string }[]
): Promise<boolean> {
  if (process.platform !== "win32" || conversions.length === 0) {
    return false;
  }

  // Build a single PowerShell invocation that opens Word once and exports all DOCX -> PDF
  const pairsPs = conversions
    .map(
      ({ docxPath, pdfPath }) =>
        `  @('${docxPath.replace(/'/g, "''")}', '${pdfPath.replace(/'/g, "''")}')`
    )
    .join(",\n");

  const psScript = `
$ErrorActionPreference = 'Stop'
$word = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $pairs = @(
${pairsPs}
  )
  foreach ($p in $pairs) {
    $doc = $word.Documents.Open($p[0], $false, $true)
    # 17 = wdExportFormatPDF; OptimizeFor=0 (print), BitmapMissingFonts=$false, UseISO19005_1=$false
    $doc.ExportAsFixedFormat($p[1], 17, $false, 0, 0, 1, 1, 0, $true, $true, 1, $true, $true, $false)
    $doc.Close([ref]$false)
  }
} finally {
  if ($word -ne $null) {
    $word.Quit([ref]$false)
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($word) | Out-Null
  }
}
`;

  const proc = Bun.spawn(
    ["powershell", "-NoProfile", "-NonInteractive", "-Command", psScript],
    { stdout: "pipe", stderr: "pipe" }
  );
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    const stderr = await new Response(proc.stderr).text();
    console.warn("Could not auto-convert DOCX to PDF via Microsoft Word:", stderr.trim());
    return false;
  }
  return true;
}

export async function exportAtsResumes(
  rootDir = process.cwd(),
  options: { docxOnly?: boolean; silent?: boolean } = {}
): Promise<void> {
  const contentDir = join(rootDir, "content");
  const outDir = join(rootDir, "dist");
  await mkdir(outDir, { recursive: true });

  const data = await loadResumeData(contentDir);
  const versions = getVersions(data.config);

  const conversions: { docxPath: string; pdfPath: string; baseName: string }[] = [];

  for (const version of versions) {
    const resolved = resolveResumeForVersion(data, version);
    const baseName = getExportBaseName(data.profile.name, version);
    const docTitle = baseName.replace(/_/g, " ");

    const docxBuffer = generateResumeDocx(resolved, docTitle);
    const docxPath = resolve(outDir, `${baseName}.docx`);
    const pdfPath = resolve(outDir, `${baseName}.pdf`);

    await Bun.write(docxPath, docxBuffer);
    if (!options.silent) {
      console.log(`Generated ATS DOCX: dist/${baseName}.docx`);
    }
    conversions.push({ docxPath, pdfPath, baseName });
  }

  const skipPdf =
    options.docxOnly === true || process.argv.includes("--docx-only");
  if (!skipPdf) {
    const ok = await convertDocxToPdfWithWord(conversions);
    if (ok && !options.silent) {
      for (const c of conversions) {
        console.log(`Generated ATS PDF (Microsoft Word engine): dist/${c.baseName}.pdf`);
      }
    }
  }
}

if (import.meta.main) {
  await exportAtsResumes();
}
