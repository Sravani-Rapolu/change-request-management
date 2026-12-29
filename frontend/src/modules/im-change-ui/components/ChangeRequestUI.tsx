import { useEffect, useMemo, useRef, useState, type UIEvent } from "react";
import JSZip from "jszip";

type RemedyChangeType =
  | "General"
  | "Firewall"
  | "Server / OS"
  | "DNS"
  | "Certificate / SSL"
  | "Network Routing / Switching"
  | "Storage"
  | "Cloud (Azure/AWS)"
  | "VPN"
  | "Load Balancer (F5)"
  | "Hardware Replacement";
type IPCentreChangeType =
  | "General"
  | "Software Upgrade & Patching"
  | "Branch Commissioning / Relocation / Decommissioning"
  | "WAN Circuit Commissioning / Upgrade / Migration"
  | "Route Advertisement"
  | "Certificate Renewals (on f5 load balancers and Infoblox GRID)"
  | "Network Hardware Install / Replace / Decommission"
  | "Device Reboot"
  | "HA Failover"
  | "Security Hardening"
  | "Configuration Cleanup"
  | "Planned Power Maintenance"
  | "Firewall Policy / NAT Rule / VPN Change"
  | "SD-WAN Policy";
type ChangeType = RemedyChangeType | IPCentreChangeType;
type ActionType = "accept" | "modify" | "reject";
type ChangeFlow = "remedy" | "ipcentre";

type ConfidenceResponse = {
  score: number;
  cosine_score: number;
  label: string;
  top_score: number;
  avg_score: number;
  section_diversity: number;
  reasons: string[];
  improvement_tips: string[];
};

type StructureResponse = {
  score: number;
  sections_found: number;
  sections_expected: number;
};

type RetrievalMatchResponse = {
  change_id: string;
  score: number;
  section: string;
  change_type: string;
  tool: string;
  environment: string;
  snippet: string;
};

type AIReviewChecklistItemResponse = {
  item: string;
  status: string;
  rationale: string;
};

type MOPResponse = {
  mop: string;
  implementer_notes: string;
  confidence: ConfidenceResponse;
  structure: StructureResponse;
  top_retrieval_matches: RetrievalMatchResponse[];
  ai_review_checklist: AIReviewChecklistItemResponse[];
};

type SubmissionRecord = {
  action: ActionType;
  payload: Record<string, unknown>;
  postSubmission: string[];
};

const remedyChangeTypeOptions: RemedyChangeType[] = [
  "General",
  "Firewall",
  "Server / OS",
  "DNS",
  "Certificate / SSL",
  "Network Routing / Switching",
  "Storage",
  "Cloud (Azure/AWS)",
  "VPN",
  "Load Balancer (F5)",
  "Hardware Replacement"
];

const ipcentreChangeTypeOptions: IPCentreChangeType[] = [
  "General",
  "Software Upgrade & Patching",
  "Branch Commissioning / Relocation / Decommissioning",
  "WAN Circuit Commissioning / Upgrade / Migration",
  "Route Advertisement",
  "Certificate Renewals (on f5 load balancers and Infoblox GRID)",
  "Network Hardware Install / Replace / Decommission",
  "Device Reboot",
  "HA Failover",
  "Security Hardening",
  "Configuration Cleanup",
  "Planned Power Maintenance",
  "Firewall Policy / NAT Rule / VPN Change",
  "SD-WAN Policy",
];

const manualChecklistItems: string[] = [
  "Related ticket has been reviewed",
  "Correct location",
  "Correct server(s) listed and populated in Relationship tab",
  "Correct start/end time (date/time zone)",
  "Correct Change Class selected (Standard (QB) / Normal)",
  "Validated no overlap in CRQ Calendar",
  "Collision Detection checked",
  "MOP steps technically correct (files staged if required)",
  "Correct part delivery confirmed",
  "Sufficient time to complete",
  "Roll-back plan provided and accurate",
  "Communication details accurate",
  "Workgroup/s added in the Tasks tab"
];

const checklistItemsWithoutAnalysis = new Set<string>([
  "Related ticket has been reviewed",
  "Validated no overlap in CRQ Calendar",
  "Collision Detection checked",
  "Workgroup/s added in the Tasks tab"
]);

function normalizeChecklistStatus(status: string): "pass" | "partial" | "fail" {
  const normalized = status.trim().toLowerCase();
  if (normalized === "pass") return "pass";
  if (normalized === "fail") return "fail";
  return "partial";
}

function formatChecklistStatus(status: string) {
  return normalizeChecklistStatus(status).toUpperCase();
}

function parsePocValues(input: string): string[] {
  const parts = input
    .split(/[\n,;]+/)
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  return Array.from(new Set(parts));
}

function isExcelFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  return lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls");
}

function getChangeFormMetadata(file: File | null) {
  if (!file) {
    return undefined;
  }

  return {
    file_name: file.name,
    file_size_bytes: file.size,
    mime_type: file.type || "application/octet-stream",
    last_modified_ms: file.lastModified,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

type PreviewSection = {
  heading: string;
  lines: string[];
};

type IpCentreMopFields = {
  customerName: string;
  crqNumber: string;
  plannedStart: string;
  plannedEnd: string;
  durationHours: string;
  mopWrittenBy: string;
  peerReviewedBy: string;
  mopWrittenDate: string;
  mopModified: string;
  mopVersion: string;
  affectedServices: string;
  teamsAndVendor: string;
  resourceName: string;
  downtimeRequired: string;
  crqType: string;
  vendorInvolved: string;
  criticalCi: string;
  changeFamiliarity: string;
  rollbackComplexity: string;
  backupType: string;
  riskNotes: string;
  impactNotes: string;
  availabilityNotes: string;
  commToMembers: string;
  commCcRecipients: string;
  commFrequency: string;
  changeDescription: string;
  businessJustification: string;
};

type IpCentreFieldDefinition = {
  key: keyof IpCentreMopFields;
  patterns: RegExp[];
  multiline?: boolean;
  maxLines?: number;
};

const headingMatchers: RegExp[] = [
  /^change request methods of procedure \(mop\)$/i,
  /^pre-?requisites?\/?\s*pre-?checks?$/i,
  /^implementation plan$/i,
  /^communication plan$/i,
  /^contingency\s*\/\s*backout plan$/i,
  /^backout plan$/i,
  /^rollback plan$/i,
  /^test\s*\/\s*validation plan$/i,
  /^validation plan$/i,
  /^change description$/i,
  /^describe change description$/i,
  /^affected services\/ci$/i,
  /^teams and vendor(?: \(if any\))?$/i,
  /^resource name(?: \(if assigned\))?$/i,
  /^mop written by$/i,
  /^peer reviewed by$/i,
  /^mop written date$/i,
  /^mop version$/i,
  /^did mop was modified$/i,
  /^business justification$/i,
  /^step\s*\d+[:.)]?$/i
];

const ipCentreFieldDefinitions: IpCentreFieldDefinition[] = [
  {
    key: "customerName",
    patterns: [/^customer\s*name\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "crqNumber",
    patterns: [
      /^(?:change\s*record\s*\/?\s*rfc\s*number|change\s*record|rfc\s*number|crq\s*(?:\/\s*rfc)?\s*number)\b\s*[:\-–]?\s*(.*)$/i
    ]
  },
  {
    key: "plannedStart",
    patterns: [
      /^planned\s*start\b\s*[:\-–]?\s*(.*)$/i,
      /^planned\s*implementation\s*date\s*\/?\s*time(?:\s*\([^)]*time\s*zone[^)]*\))?\s*[:\-–]?\s*(.*)$/i
    ]
  },
  {
    key: "plannedEnd",
    patterns: [/^planned\s*end\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "durationHours",
    patterns: [
      /^(?:approx(?:imate)?\s*duration\s*of\s*change\s*in\s*hours|duration(?:\s*in\s*hours)?)\b\s*[:\-–]?\s*(.*)$/i
    ]
  },
  {
    key: "mopWrittenBy",
    patterns: [/^mop\s*written\s*by\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "peerReviewedBy",
    patterns: [/^peer\s*reviewed\s*by\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "mopWrittenDate",
    patterns: [/^mop\s*written\s*date\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "mopModified",
    patterns: [/^(?:did\s*mop\s*was\s*modified|was\s*the?\s*mop\s*modified)\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "mopVersion",
    patterns: [/^mop\s*version\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "affectedServices",
    patterns: [/^(?:affected\s*services\s*\/?\s*ci|affected\s*service(?:s)?|affected\s*ci)\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "teamsAndVendor",
    patterns: [/^teams?\s*and\s*vendor(?:\s*\(if\s*any\))?\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "resourceName",
    patterns: [/^resource\s*name(?:\s*\(if\s*assigned\))?\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "downtimeRequired",
    patterns: [/^downtime\s*required\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "crqType",
    patterns: [/^(?:crq\s*\/?\s*rfc\s*type|crq\s*type|rfc\s*type)\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "vendorInvolved",
    patterns: [/^(?:is\s*vendor\s*involved\s*in\s*implementation|vendor\s*involved)\??\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "criticalCi",
    patterns: [
      /^(?:does\s*the\s*change\s*affect\s*a\s*critical\s*ci\s*or\s*business\s*service|critical\s*ci\s*or\s*business\s*service\s*affected)\??\s*[:\-–]?\s*(.*)$/i
    ]
  },
  {
    key: "changeFamiliarity",
    patterns: [/^(?:how\s*familiar\s*is\s*this\s*type\s*of\s*change|change\s*familiarity)\??\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "rollbackComplexity",
    patterns: [
      /^(?:how\s*complex\s*will\s*it\s*be\s*to\s*(?:\(\s*roll\s*back\s*\)\s*)?(?:back-?out|roll\s*back)\s*the\s*change|rollback\s*complexity|back-?out\s*complexity)\b\s*[:\-–]?\s*(.*)$/i
    ]
  },
  {
    key: "backupType",
    patterns: [/^backup\s*type\s*available\b\s*[:\-–]?\s*(.*)$/i]
  },
  {
    key: "riskNotes",
    patterns: [/^risk\s*assessment\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "impactNotes",
    patterns: [/^impact\s*assessment\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "availabilityNotes",
    patterns: [/^service\s*availability\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "commToMembers",
    patterns: [/^to\s*members\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "commCcRecipients",
    patterns: [/^cc\s*recipients\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "commFrequency",
    patterns: [/^(?:communication\s*frequency|please\s*mention\s*communication\s*frequency)\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "changeDescription",
    patterns: [/^(?:describe\s*change\s*description|change\s*description)\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  },
  {
    key: "businessJustification",
    patterns: [/^business\s*justification\b\s*[:\-–]?\s*(.*)$/i],
    multiline: true
  }
];

const ipCentreStructuralStripMatchers: RegExp[] = [
  /^change request methods of procedure \(mop\)$/i,
  /^planned\s*implementation\s*date\s*\/?\s*time(?:\s*\([^)]*time\s*zone[^)]*\))?$/i,
  /^change\s*risk\s*assessment\s*\(select\s*the\s*drop-?down\s*list\)$/i,
  /^additional\s*notes\/comments\s*related\s*to\s*risk\s*assessment(?:\s*\(if\s*any\))?$/i
];

function createEmptyIpCentreMopFields(): IpCentreMopFields {
  return {
    customerName: "",
    crqNumber: "",
    plannedStart: "",
    plannedEnd: "",
    durationHours: "",
    mopWrittenBy: "",
    peerReviewedBy: "",
    mopWrittenDate: "",
    mopModified: "",
    mopVersion: "",
    affectedServices: "",
    teamsAndVendor: "",
    resourceName: "",
    downtimeRequired: "",
    crqType: "",
    vendorInvolved: "",
    criticalCi: "",
    changeFamiliarity: "",
    rollbackComplexity: "",
    backupType: "",
    riskNotes: "",
    impactNotes: "",
    availabilityNotes: "",
    commToMembers: "",
    commCcRecipients: "",
    commFrequency: "",
    changeDescription: "",
    businessJustification: ""
  };
}

function normalizePreviewHeading(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, "")
    .replace(/\s*:\s*$/, "")
    .trim();
}

function isPreviewHeading(line: string): boolean {
  if (/^#{1,6}\s+\S/.test(line.trim())) {
    return true;
  }
  const normalized = normalizePreviewHeading(line);
  if (!normalized || normalized.length > 90) {
    return false;
  }
  if (headingMatchers.some((pattern) => pattern.test(normalized))) {
    return true;
  }
  if (/^[A-Z0-9][A-Z0-9\s/&(),.'-]+$/.test(normalized)) {
    return true;
  }
  return /^[A-Z][A-Za-z0-9/&(),.'-]+(?:\s+[A-Z][A-Za-z0-9/&(),.'-]+){0,7}$/.test(normalized) && !/[.]/.test(normalized);
}

function splitIntoSections(body: string): PreviewSection[] {
  const lines = body
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return [];
  }

  const sections: PreviewSection[] = [];
  let current: PreviewSection | null = null;

  for (const line of lines) {
    if (isPreviewHeading(line)) {
      if (current && current.lines.length > 0) {
        sections.push(current);
      }
      current = {
        heading: normalizePreviewHeading(line),
        lines: []
      };
      continue;
    }

    if (!current) {
      current = { heading: "", lines: [] };
    }
    current.lines.push(line);
  }

  if (current && (current.heading || current.lines.length > 0)) {
    sections.push(current);
  }

  return sections;
}

function renderSectionBody(body: string): string {
  const lines = body
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const html: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };

  for (const line of lines) {
    const bullet = line.match(/^\s*[\-\u2022•]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+[\.\)]\s+(.+)$/);
    const listItem = bullet?.[1] ?? numbered?.[1] ?? null;

    if (listItem) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${escapeXml(listItem)}</li>`);
      continue;
    }

    closeList();
    html.push(`<p>${escapeXml(line)}</p>`);
  }

  closeList();
  return html.join("");
}

function renderDocumentSection(heading: string, body: string): string {
  const content = renderSectionBody(body);
  const safeHeading = heading || "Section";
  return `
      <table class="preview-table section-table" role="presentation">
        <tbody>
          <tr>
            <th colspan="2">${escapeXml(safeHeading)}</th>
          </tr>
          <tr>
            <td class="section-body" colspan="2">${content || "<p>No content available.</p>"}</td>
          </tr>
        </tbody>
      </table>
    `;
}

function renderDocumentBody(body: string): string {
  const sections = splitIntoSections(body);
  if (sections.length === 0) {
    return renderDocumentSection("Content", "No content available.");
  }

  return sections
    .map((section, index) => renderDocumentSection(section.heading || `Section ${index + 1}`, section.lines.join("\n")))
    .join("");
}

function extractPlannedWindowValues(value: string): { plannedStart: string; plannedEnd: string } {
  const startEndMatch = value.match(/planned\s*start\s*[:\-–]?\s*(.+?)(?:\s*\/\s*planned\s*end\s*[:\-–]?\s*(.+))?$/i);
  if (startEndMatch) {
    return {
      plannedStart: startEndMatch[1]?.trim() ?? "",
      plannedEnd: startEndMatch[2]?.trim() ?? ""
    };
  }

  const endMatch = value.match(/planned\s*end\s*[:\-–]?\s*(.+)$/i);
  return {
    plannedStart: "",
    plannedEnd: endMatch?.[1]?.trim() ?? ""
  };
}

function normalizeIpCentrePlannedWindow(fields: IpCentreMopFields): IpCentreMopFields {
  const nextFields = { ...fields };

  if (nextFields.plannedStart) {
    const extracted = extractPlannedWindowValues(nextFields.plannedStart);
    if (extracted.plannedStart) {
      nextFields.plannedStart = extracted.plannedStart;
    }
    if (!nextFields.plannedEnd && extracted.plannedEnd) {
      nextFields.plannedEnd = extracted.plannedEnd;
    }
  }

  if (nextFields.plannedEnd) {
    const extracted = extractPlannedWindowValues(nextFields.plannedEnd);
    if (!nextFields.plannedStart && extracted.plannedStart) {
      nextFields.plannedStart = extracted.plannedStart;
    }
    if (extracted.plannedEnd) {
      nextFields.plannedEnd = extracted.plannedEnd;
    }
  }

  return nextFields;
}

function isIpCentreFieldLabel(line: string): boolean {
  return ipCentreFieldDefinitions.some((definition) => definition.patterns.some((pattern) => pattern.test(line)));
}

// Only stop metadata-value collection at an EXPLICITLY known section heading
// (headingMatchers), not the generic Title-Case/ALL-CAPS heuristic that
// isPreviewHeading also uses for narrative text. That looser heuristic
// matches short legitimate values too (e.g. "Allegion", "CHG0058559", "No",
// "1.0", "N/A", "Low"), which would wrongly end value collection on the very
// next line and leave the field blank.
function isKnownNarrativeHeading(line: string): boolean {
  // A raw markdown '#' heading is unambiguous - it's never a legitimate field value.
  if (/^#{1,6}\s+\S/.test(line.trim())) {
    return true;
  }
  const normalized = normalizePreviewHeading(line);
  if (!normalized || normalized.length > 90) {
    return false;
  }
  return headingMatchers.some((pattern) => pattern.test(normalized));
}

function isIpCentreBoundaryLine(line: string): boolean {
  return isIpCentreFieldLabel(line) || isKnownNarrativeHeading(line);
}

function extractIpCentreMopFields(mopText: string): { fields: IpCentreMopFields; remainingText: string } {
  const originalLines = mopText.split(/\r?\n/);
  const consumedLines = new Set<number>();
  const fields = createEmptyIpCentreMopFields();

  for (const definition of ipCentreFieldDefinitions) {
    for (let index = 0; index < originalLines.length; index += 1) {
      if (consumedLines.has(index)) {
        continue;
      }

      const line = originalLines[index]?.trim() ?? "";
      if (!line) {
        continue;
      }

      let matched = false;
      for (const pattern of definition.patterns) {
        const match = line.match(pattern);
        if (!match) {
          continue;
        }

        matched = true;
        consumedLines.add(index);
        const inlineValue = (match[1] ?? "").trim();

        if (inlineValue) {
          if (!fields[definition.key]) {
            fields[definition.key] = inlineValue;
          }
          break;
        }

        const collectedLines: string[] = [];
        const collectedIndexes: number[] = [];
        let blankRun = 0;
        const maxLines = definition.maxLines ?? 15;

        for (let cursor = index + 1; cursor < originalLines.length && collectedLines.length < maxLines; cursor += 1) {
          const candidate = originalLines[cursor] ?? "";
          const trimmedCandidate = candidate.trim();

          if (!trimmedCandidate) {
            blankRun += 1;
            if (blankRun >= 2) {
              break;
            }
            continue;
          }

          if (isIpCentreBoundaryLine(trimmedCandidate)) {
            break;
          }

          blankRun = 0;
          collectedIndexes.push(cursor);
          collectedLines.push(trimmedCandidate);
        }

        for (const consumedIndex of collectedIndexes) {
          consumedLines.add(consumedIndex);
        }

        const capturedValue = definition.multiline
          ? collectedLines.join("\n").trim()
          : collectedLines.join(" ").trim();
        if (!fields[definition.key] && capturedValue) {
          fields[definition.key] = capturedValue;
        }
        break;
      }

      if (matched && fields[definition.key]) {
        break;
      }
    }
  }

  const normalizedFields = normalizeIpCentrePlannedWindow(fields);
  const remainingText = originalLines
    .filter((line, index) => !consumedLines.has(index) && !ipCentreStructuralStripMatchers.some((pattern) => pattern.test(line.trim())))
    .join("\n")
    .trim();

  return {
    fields: normalizedFields,
    remainingText
  };
}

function mopTextToWordParagraphs(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const safeLine = escapeXml(line);
      return `<w:p><w:r><w:t xml:space="preserve">${safeLine || " "}</w:t></w:r></w:p>`;
    })
    .join("");
}

function formatPreviewCellText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => escapeXml(line))
    .join("<br />");
}

function renderPreviewValueCell(text: string): string {
  return `<td>${formatPreviewCellText(text)}</td>`;
}

function renderPreviewValueRow(values: string[]): string {
  return `<tr>${values.map((value) => renderPreviewValueCell(value)).join("")}</tr>`;
}

function renderPreviewHeaderRow(labels: string[]): string {
  return `<tr>${labels.map((label) => `<th>${escapeXml(label)}</th>`).join("")}</tr>`;
}

function renderPreviewFullWidthTable(title: string, bodyHtml?: string, tone: "bright" | "medium" | "pale" = "bright"): string {
  const toneClass = `tone-${tone}`;
  if (bodyHtml === undefined) {
    return `
      <table class="preview-table section-table ${toneClass}" role="presentation">
        <tbody>
          <tr>
            <th colspan="3">${escapeXml(title)}</th>
          </tr>
        </tbody>
      </table>
    `;
  }

  return `
    <table class="preview-table section-table ${toneClass}" role="presentation">
      <tbody>
        <tr>
          <td colspan="3" class="section-body">${bodyHtml}</td>
        </tr>
      </tbody>
    </table>
  `;
}

function buildIpCentrePlannedWindow(fields: IpCentreMopFields): string {
  const parts: string[] = [];
  if (fields.plannedStart) {
    parts.push(`Planned Start: ${fields.plannedStart}`);
  }
  if (fields.plannedEnd) {
    parts.push(`Planned End: ${fields.plannedEnd}`);
  }
  return parts.join(" / ");
}

function buildIpCentreRiskNotesHtml(fields: IpCentreMopFields): string {
  return [
    `<p><strong>Additional notes/Comments related to Risk assessment (if any):</strong></p>`,
    `<p><strong>Risk Assessment:</strong>${fields.riskNotes ? ` ${formatPreviewCellText(fields.riskNotes)}` : ""}</p>`,
    `<p><strong>Impact Assessment:</strong>${fields.impactNotes ? ` ${formatPreviewCellText(fields.impactNotes)}` : ""}</p>`,
    `<p><strong>Service Availability:</strong>${fields.availabilityNotes ? ` ${formatPreviewCellText(fields.availabilityNotes)}` : ""}</p>`
  ].join("");
}

function renderIpCentreCommunicationPreviewTables(fields: IpCentreMopFields): string {
  return `
    <table class="preview-table section-table nested-table" role="presentation">
      <tbody>
        ${renderPreviewHeaderRow(["To Members", "Cc Recipients"])}
        ${renderPreviewValueRow([fields.commToMembers, fields.commCcRecipients])}
      </tbody>
    </table>
    ${renderPreviewFullWidthTable("", `<p>${formatPreviewCellText(fields.commFrequency)}</p>`, "pale")}
  `;
}

function renderIpCentreCommunicationPreviewSection(body: string, fields: IpCentreMopFields): string {
  const narrativeBody = renderSectionBody(body);
  return `
    <table class="preview-table section-table" role="presentation">
      <tbody>
        <tr>
          <th colspan="2">Communication Plan</th>
        </tr>
        <tr>
          <td class="section-body" colspan="2">
            ${renderIpCentreCommunicationPreviewTables(fields)}
            ${narrativeBody}
          </td>
        </tr>
      </tbody>
    </table>
  `;
}

function hasIpCentreCommunicationFields(fields: IpCentreMopFields): boolean {
  return Boolean(fields.commToMembers || fields.commCcRecipients || fields.commFrequency);
}

function isBackoutOrValidationHeading(heading: string): boolean {
  return /^(?:contingency\s*\/\s*backout plan|backout plan|rollback plan|test\s*\/\s*validation plan|validation plan)$/i.test(
    normalizePreviewHeading(heading)
  );
}

function renderIpCentreNarrativePreviewSections(remainingText: string, fields: IpCentreMopFields): string {
  const sections = splitIntoSections(remainingText);
  if (sections.length === 0) {
    return hasIpCentreCommunicationFields(fields) ? renderIpCentreCommunicationPreviewSection("", fields) : "";
  }

  const renderedSections: string[] = [];
  let communicationRendered = false;

  sections.forEach((section, index) => {
    const heading = section.heading || `Section ${index + 1}`;
    const body = section.lines.join("\n");
    const normalizedHeading = normalizePreviewHeading(heading);

    if (!communicationRendered && hasIpCentreCommunicationFields(fields) && isBackoutOrValidationHeading(normalizedHeading)) {
      renderedSections.push(renderIpCentreCommunicationPreviewSection("", fields));
      communicationRendered = true;
    }

    if (/^communication plan$/i.test(normalizedHeading)) {
      renderedSections.push(renderIpCentreCommunicationPreviewSection(body, fields));
      communicationRendered = true;
      return;
    }

    renderedSections.push(renderDocumentSection(heading, body));
  });

  if (!communicationRendered && hasIpCentreCommunicationFields(fields)) {
    renderedSections.push(renderIpCentreCommunicationPreviewSection("", fields));
  }

  return renderedSections.join("");
}

function wordParagraph(
  text: string,
  options: { bold?: boolean; size?: number; spacingBefore?: number; spacingAfter?: number; align?: "left" | "center" } = {}
): string {
  const runProperties = [
    options.bold ? "<w:b/>" : "",
    options.size ? `<w:sz w:val="${options.size}"/>` : ""
  ]
    .filter(Boolean)
    .join("");
  const paragraphProperties = [
    options.spacingBefore !== undefined || options.spacingAfter !== undefined
      ? `<w:spacing${options.spacingBefore !== undefined ? ` w:before="${options.spacingBefore}"` : ""}${options.spacingAfter !== undefined ? ` w:after="${options.spacingAfter}"` : ""}/>`
      : "",
    options.align === "center" ? `<w:jc w:val="center"/>` : ""
  ]
    .filter(Boolean)
    .join("");

  return `<w:p>${paragraphProperties ? `<w:pPr>${paragraphProperties}</w:pPr>` : ""}<w:r>${runProperties ? `<w:rPr>${runProperties}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(text || " ")}</w:t></w:r></w:p>`;
}

// Exact colors/borders lifted from the real MOP templates (templates\*.docx):
// bright cyan-blue for most header/label bars, medium blue only for the
// "Change Risk Assessment" sub-title, and pale blue for the risk notes /
// communication-frequency cells. Borders use Word's built-in "Table Grid"
// style: thin (0.5pt) single black lines.
const MOP_FILL_BRIGHT_BLUE = "00B0F0";
const MOP_FILL_MEDIUM_BLUE = "45B0E1";
const MOP_FILL_PALE_BLUE = "C1E4F5";

function wordTableCell(
  text: string,
  options: { gridSpan?: number; bold?: boolean; fill?: string; align?: "left" | "center"; size?: number } = {}
): string {
  const paragraphProps = { bold: options.bold, size: options.size, ...(options.align === "center" ? { align: "center" as const } : {}) };
  const paragraphs = (text || "")
    .split(/\r?\n/)
    .map((line) => wordParagraph(line, paragraphProps))
    .join("") || wordParagraph(" ", paragraphProps);
  const cellProperties = [
    `<w:tcW w:w="0" w:type="auto"/>`,
    options.gridSpan ? `<w:gridSpan w:val="${options.gridSpan}"/>` : "",
    options.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${options.fill}"/>` : ""
  ]
    .filter(Boolean)
    .join("");

  return `<w:tc><w:tcPr>${cellProperties}</w:tcPr>${paragraphs}</w:tc>`;
}

function wordTableRow(cells: string[]): string {
  return `<w:tr>${cells.join("")}</w:tr>`;
}

function wordTable(rows: string[], options: { columnCount?: number } = {}): string {
  const columnCount = options.columnCount ?? 3;
  const gridWidth = columnCount === 2 ? 4320 : 2880;
  const gridColumns = Array.from({ length: columnCount }, () => `<w:gridCol w:w="${gridWidth}"/>`).join("");

  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tblBorders></w:tblPr><w:tblGrid>${gridColumns}</w:tblGrid>${rows.join("")}</w:tbl>`;
}

function wordSectionHeading(text: string): string {
  return wordParagraph(text, { bold: true, size: 28, spacingBefore: 180, spacingAfter: 120 });
}

function buildCommunicationPlanDocxBlock(fields: IpCentreMopFields, headingText: string, narrativeBody?: string): string {
  return [
    wordSectionHeading(headingText),
    wordTable(
      [
        wordTableRow([
          wordTableCell("To Members", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("Cc Recipients", { bold: true, fill: MOP_FILL_BRIGHT_BLUE })
        ]),
        wordTableRow([
          wordTableCell(fields.commToMembers),
          wordTableCell(fields.commCcRecipients)
        ])
      ],
      { columnCount: 2 }
    ),
    wordTable([wordTableRow([wordTableCell(fields.commFrequency, { gridSpan: 2, fill: MOP_FILL_PALE_BLUE })])], { columnCount: 2 }),
    narrativeBody ? mopTextToWordParagraphs(narrativeBody) : ""
  ].join("");
}

function buildDocxNarrativeSections(remainingText: string, fields: IpCentreMopFields): string {
  const sections = splitIntoSections(remainingText);
  if (sections.length === 0) {
    return hasIpCentreCommunicationFields(fields) ? buildCommunicationPlanDocxBlock(fields, "Communication Plan") : "";
  }

  const renderedSections: string[] = [];
  let communicationRendered = false;

  sections.forEach((section) => {
    const body = section.lines.join("\n");
    const normalizedHeading = normalizePreviewHeading(section.heading);

    if (!communicationRendered && hasIpCentreCommunicationFields(fields) && isBackoutOrValidationHeading(normalizedHeading)) {
      renderedSections.push(buildCommunicationPlanDocxBlock(fields, "Communication Plan"));
      communicationRendered = true;
    }

    if (/^communication plan$/i.test(normalizedHeading)) {
      renderedSections.push(buildCommunicationPlanDocxBlock(fields, section.heading || "Communication Plan", body));
      communicationRendered = true;
      return;
    }

    if (!section.heading) {
      renderedSections.push(mopTextToWordParagraphs(body));
      return;
    }

    renderedSections.push(`${wordSectionHeading(section.heading)}${body ? mopTextToWordParagraphs(body) : ""}`);
  });

  if (!communicationRendered && hasIpCentreCommunicationFields(fields)) {
    renderedSections.push(buildCommunicationPlanDocxBlock(fields, "Communication Plan"));
  }

  return renderedSections.join("");
}

async function buildDocxFile(title: string, mopContent: string): Promise<Blob> {
  const zip = new JSZip();
  const createdAt = new Date().toISOString();
  const { fields, remainingText } = extractIpCentreMopFields(mopContent);
  const plannedWindow = buildIpCentrePlannedWindow(fields);
  const documentXmlBody = [
    wordTable([
      wordTableRow([
        wordTableCell("Change Request Methods of Procedure (MOP)", {
          gridSpan: 3,
          fill: MOP_FILL_BRIGHT_BLUE,
          align: "center",
          size: 28
        })
      ])
    ]),
    wordParagraph(title, { bold: true, size: 32, spacingBefore: 180, spacingAfter: 140 }),
    wordTable(
      [
        wordTableRow([wordTableCell("Describe Change Description", { gridSpan: 3, bold: true, fill: MOP_FILL_BRIGHT_BLUE })]),
        wordTableRow([wordTableCell(fields.changeDescription, { gridSpan: 3, fill: MOP_FILL_PALE_BLUE })]),
        wordTableRow([wordTableCell("Business Justification", { gridSpan: 3, bold: true, fill: MOP_FILL_BRIGHT_BLUE })]),
        wordTableRow([wordTableCell(fields.businessJustification, { gridSpan: 3, fill: MOP_FILL_PALE_BLUE })])
      ]
    ),
    wordTable(
      [
        wordTableRow([
          wordTableCell("Customer Name", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("Change Record/RFC Number", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("Planned Implementation Date/Time (with Time zone)", { bold: true, fill: MOP_FILL_BRIGHT_BLUE })
        ]),
        wordTableRow([
          wordTableCell(fields.customerName),
          wordTableCell(fields.crqNumber),
          wordTableCell(plannedWindow)
        ]),
        wordTableRow([
          wordTableCell("Approx Duration of change in hours", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("MOP Written By", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("Peer Reviewed By", { bold: true, fill: MOP_FILL_BRIGHT_BLUE })
        ]),
        wordTableRow([
          wordTableCell(fields.durationHours),
          wordTableCell(fields.mopWrittenBy),
          wordTableCell(fields.peerReviewedBy)
        ]),
        wordTableRow([
          wordTableCell("MOP Written Date", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("Did MOP was modified", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("MOP Version", { bold: true, fill: MOP_FILL_BRIGHT_BLUE })
        ]),
        wordTableRow([
          wordTableCell(fields.mopWrittenDate),
          wordTableCell(fields.mopModified),
          wordTableCell(fields.mopVersion)
        ]),
        wordTableRow([
          wordTableCell("Affected services/CI", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("Teams and Vendor (if any)", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("Resource Name (If assigned)", { bold: true, fill: MOP_FILL_BRIGHT_BLUE })
        ]),
        wordTableRow([
          wordTableCell(fields.affectedServices),
          wordTableCell(fields.teamsAndVendor),
          wordTableCell(fields.resourceName)
        ])
      ]
    ),
    wordTable([
      wordTableRow([
        wordTableCell("Change Risk Assessment (Select the Drop-Down list)", {
          gridSpan: 3,
          bold: true,
          fill: MOP_FILL_MEDIUM_BLUE,
          size: 20
        })
      ])
    ]),
    wordTable(
      [
        wordTableRow([
          wordTableCell("Downtime Required", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("CRQ/RFC Type", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("Is Vendor involved in implementation?", { bold: true, fill: MOP_FILL_BRIGHT_BLUE })
        ]),
        wordTableRow([
          wordTableCell(fields.downtimeRequired),
          wordTableCell(fields.crqType),
          wordTableCell(fields.vendorInvolved)
        ]),
        wordTableRow([
          wordTableCell("Does the change affect a Critical CI or Business service?", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("How familiar is this type of change?", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("How complex will it be to (Roll back) back-out the change", { bold: true, fill: MOP_FILL_BRIGHT_BLUE })
        ]),
        wordTableRow([
          wordTableCell(fields.criticalCi),
          wordTableCell(fields.changeFamiliarity),
          wordTableCell(fields.rollbackComplexity)
        ]),
        wordTableRow([
          wordTableCell("Backup type Available", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("", { bold: true, fill: MOP_FILL_BRIGHT_BLUE }),
          wordTableCell("", { bold: true, fill: MOP_FILL_BRIGHT_BLUE })
        ]),
        wordTableRow([
          wordTableCell(fields.backupType),
          wordTableCell(""),
          wordTableCell("")
        ])
      ]
    ),
    wordTable([
      wordTableRow([
        wordTableCell(
          [
            "Additional notes/Comments related to Risk assessment (if any):",
            `Risk Assessment:${fields.riskNotes ? ` ${fields.riskNotes}` : ""}`,
            `Impact Assessment:${fields.impactNotes ? ` ${fields.impactNotes}` : ""}`,
            `Service Availability:${fields.availabilityNotes ? ` ${fields.availabilityNotes}` : ""}`
          ].join("\n"),
          { gridSpan: 3, bold: true, fill: MOP_FILL_PALE_BLUE, size: 20 }
        )
      ])
    ]),
    buildDocxNarrativeSections(remainingText, fields)
  ].join("");
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas"
xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
xmlns:v="urn:schemas-microsoft-com:vml"
xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing"
xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
xmlns:w10="urn:schemas-microsoft-com:office:word"
xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"
xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"
xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk"
xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml"
xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
mc:Ignorable="w14 wp14">
  <w:body>
    ${documentXmlBody}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
      <w:cols w:space="720"/>
      <w:docGrid w:linePitch="360"/>
    </w:sectPr>
  </w:body>
</w:document>`;
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;
  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const docPropsCoreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
xmlns:dc="http://purl.org/dc/elements/1.1/"
xmlns:dcterms="http://purl.org/dc/terms/"
xmlns:dcmitype="http://purl.org/dc/dcmitype/"
xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>Copilot CLI</dc:creator>
  <cp:lastModifiedBy>Copilot CLI</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${createdAt}</dcterms:created>
</cp:coreProperties>`;
  const docPropsAppXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"
xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Microsoft Office Word</Application>
</Properties>`;

  zip.file("[Content_Types].xml", contentTypesXml);
  zip.folder("_rels")?.file(".rels", relsXml);
  zip.folder("docProps")?.file("core.xml", docPropsCoreXml);
  zip.folder("docProps")?.file("app.xml", docPropsAppXml);
  zip.folder("word")?.file("document.xml", documentXml);

  return zip.generateAsync({ type: "blob" });
}

function buildMopPreviewHtml(title: string, mopContent: string): string {
  const { fields, remainingText } = extractIpCentreMopFields(mopContent);
  const plannedWindow = buildIpCentrePlannedWindow(fields);
  const narrativeSectionsHtml = renderIpCentreNarrativePreviewSections(remainingText, fields);

  return `<!doctype html>
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${escapeXml(title)} - Preview</title>
      <style>
        * { box-sizing: border-box; }
        body {
          font-family: "Aptos", Calibri, "Segoe UI", Arial, sans-serif;
          margin: 0;
          padding: 28px 20px 40px;
          background: #d4dbe4;
          color: #1f1f1f;
        }
        .shell { max-width: 900px; margin: 0 auto; }
        .page {
          background: #fff;
          border: 1px solid #b8c3ce;
          box-shadow: 0 16px 40px rgba(20, 34, 52, 0.16);
          padding: 18px 20px 24px;
        }
        .preview-table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          margin: 0;
        }
        .title-table td {
          border: 1px solid #444;
          background: #00b0f0;
          text-align: center;
          font-size: 1.18rem;
          font-weight: 400;
          color: #1f1f1f;
          padding: 14px 16px;
        }
        .meta {
          margin: 10px 2px 16px;
          color: #5a6776;
          font-size: 0.92rem;
        }
        .section-table {
          margin-top: 14px;
          border: 1px solid #444;
        }
        .section-table th {
          padding: 10px 14px;
          text-align: left;
          background: #00b0f0;
          color: #1f1f1f;
          font-size: 0.95rem;
          font-weight: 700;
          border-bottom: 1px solid #444;
        }
        .section-table.tone-medium th {
          background: #45b0e1;
        }
        .section-table.tone-pale th,
        .section-table.tone-pale td.section-body {
          background: #c1e4f5;
        }
        .section-table td {
          padding: 10px 14px;
          border-top: 1px solid #444;
          border-right: 1px solid #444;
          vertical-align: top;
          font-size: 11pt;
          line-height: 1.48;
        }
        .section-table td:last-child,
        .section-table th:last-child {
          border-right: none;
        }
        .section-body {
          padding: 12px 14px 14px;
          font-size: 11pt;
          line-height: 1.48;
        }
        .section-body p { margin: 0 0 8px; }
        .section-body ul {
          margin: 8px 0 8px 20px;
          padding: 0;
          list-style: disc;
        }
        .section-body li { margin: 0 0 6px; }
        .document-title {
          margin: 16px 2px 10px;
          color: #1f1f1f;
          font-size: 1.35rem;
        }
        .nested-table {
          margin: 0 0 12px;
        }
        .section-divider {
          height: 1px;
          background: #d8e0e8;
          margin: 14px 0 0;
        }
      </style>
    </head>
    <body>
      <main class="shell">
        <div class="page">
          <table class="preview-table title-table" role="presentation">
            <tbody>
              <tr>
                <td>Change Request Methods of Procedure (MOP)</td>
              </tr>
            </tbody>
          </table>
          <h1 class="document-title">${escapeXml(title)}</h1>
          <p class="meta">${escapeXml(title)} • Preview for engineer review. Use Download to save the .docx file.</p>
          <table class="preview-table section-table" role="presentation">
            <tbody>
              ${renderPreviewHeaderRow(["Describe Change Description"])}
              ${renderPreviewValueRow([fields.changeDescription])}
              ${renderPreviewHeaderRow(["Business Justification"])}
              ${renderPreviewValueRow([fields.businessJustification])}
            </tbody>
          </table>
          <table class="preview-table section-table" role="presentation">
            <tbody>
              ${renderPreviewHeaderRow(["Customer Name", "Change Record/RFC Number", "Planned Implementation Date/Time (with Time zone)"])}
              ${renderPreviewValueRow([fields.customerName, fields.crqNumber, plannedWindow])}
              ${renderPreviewHeaderRow(["Approx Duration of change in hours", "MOP Written By", "Peer Reviewed By"])}
              ${renderPreviewValueRow([fields.durationHours, fields.mopWrittenBy, fields.peerReviewedBy])}
              ${renderPreviewHeaderRow(["MOP Written Date", "Did MOP was modified", "MOP Version"])}
              ${renderPreviewValueRow([fields.mopWrittenDate, fields.mopModified, fields.mopVersion])}
              ${renderPreviewHeaderRow(["Affected services/CI", "Teams and Vendor (if any)", "Resource Name (If assigned)"])}
              ${renderPreviewValueRow([fields.affectedServices, fields.teamsAndVendor, fields.resourceName])}
            </tbody>
          </table>
          ${renderPreviewFullWidthTable("Change Risk Assessment (Select the Drop-Down list)", undefined, "medium")}
          <table class="preview-table section-table" role="presentation">
            <tbody>
              ${renderPreviewHeaderRow(["Downtime Required", "CRQ/RFC Type", "Is Vendor involved in implementation?"])}
              ${renderPreviewValueRow([fields.downtimeRequired, fields.crqType, fields.vendorInvolved])}
              ${renderPreviewHeaderRow(["Does the change affect a Critical CI or Business service?", "How familiar is this type of change?", "How complex will it be to (Roll back) back-out the change"])}
              ${renderPreviewValueRow([fields.criticalCi, fields.changeFamiliarity, fields.rollbackComplexity])}
              ${renderPreviewHeaderRow(["Backup type Available", "", ""])}
              ${renderPreviewValueRow([fields.backupType, "", ""])}
            </tbody>
          </table>
          ${renderPreviewFullWidthTable("", buildIpCentreRiskNotesHtml(fields), "pale")}
          ${narrativeSectionsHtml}
        </div>
      </main>
    </body>
  </html>`;
}

function splitMopSections(mop: string) {
  const markers = [
    /##\s*⚠️?\s*part\s*2\s*:/i,
    /##\s*implementer\s+notes\b/i,
    /implementer\s+notes\s*:/i,
    /notes\s*&\s*assumptions/i,
    /missing\s+information/i,
  ];
  const match = markers
    .map((pattern) => pattern.exec(mop))
    .filter((result): result is RegExpExecArray => Boolean(result))
    .sort((a, b) => a.index - b.index)[0];

  if (!match || match.index === undefined) {
    return {
      mopContent: mop.trim(),
      implementerNotes: "No implementer notes were returned."
    };
  }

  return {
    mopContent: mop.slice(0, match.index).trim(),
    implementerNotes: mop.slice(match.index + match[0].length).trim() || "No implementer notes were returned."
  };
}

function normalizeMopResponse(data: Partial<MOPResponse>): MOPResponse {
  if (
    typeof data.mop !== "string" ||
    typeof data.implementer_notes !== "string" ||
    !data.confidence ||
    !data.structure ||
    typeof data.confidence.score !== "number" ||
    typeof data.confidence.cosine_score !== "number" ||
    typeof data.confidence.label !== "string" ||
    typeof data.structure.score !== "number" ||
    typeof data.structure.sections_found !== "number" ||
    typeof data.structure.sections_expected !== "number"
  ) {
    throw new Error("API returned an unexpected response format.");
  }

  return {
    mop: data.mop,
    implementer_notes: data.implementer_notes,
    confidence: {
      ...data.confidence,
      reasons: Array.isArray(data.confidence.reasons) ? data.confidence.reasons : [],
      improvement_tips: Array.isArray(data.confidence.improvement_tips) ? data.confidence.improvement_tips : [],
    },
    structure: data.structure,
    top_retrieval_matches: Array.isArray(data.top_retrieval_matches)
      ? data.top_retrieval_matches.slice(0, 3)
      : [],
    ai_review_checklist: Array.isArray(data.ai_review_checklist)
      ? data.ai_review_checklist
          .map((item) => ({
            item: typeof item?.item === "string" ? item.item : "",
            status: typeof item?.status === "string" ? item.status : "",
            rationale: typeof item?.rationale === "string" ? item.rationale : ""
          }))
          .filter((item) => item.item.trim().length > 0)
      : [],
  };
}

function mergeModifiedMopResponse(previous: MOPResponse, next: MOPResponse): MOPResponse {
  return {
    ...next,
    confidence: {
      ...next.confidence,
      reasons: previous.confidence.reasons,
      improvement_tips: previous.confidence.improvement_tips,
    },
    top_retrieval_matches: previous.top_retrieval_matches,
  };
}

type FlowPanelProps = {
  flow: ChangeFlow;
  visible: boolean;
};

function FlowPanel({ flow, visible }: FlowPanelProps) {
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [businessJustification, setBusinessJustification] = useState("");
  const [template, setTemplate] = useState("");
  const [region, setRegion] = useState("");
  const [toRecipients, setToRecipients] = useState("");
  const [ccRecipients, setCcRecipients] = useState("");
  const [bccRecipients, setBccRecipients] = useState("");
  const [changeFormFile, setChangeFormFile] = useState<File | null>(null);
  const [changeType, setChangeType] = useState<ChangeType>(
    flow === "ipcentre" ? ipcentreChangeTypeOptions[0] : remedyChangeTypeOptions[0]
  );
  const [loading, setLoading] = useState(false);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<MOPResponse | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [previewMode, setPreviewMode] = useState<"document" | "text">(flow === "ipcentre" ? "document" : "text");
  const [actionType, setActionType] = useState<ActionType>("accept");
  const [modifiedMop, setModifiedMop] = useState("");
  const [feedbackText, setFeedbackText] = useState("");
  const [rating, setRating] = useState(0);
  const [submissionRecord, setSubmissionRecord] = useState<SubmissionRecord | null>(null);
  const [hasTriedGenerate, setHasTriedGenerate] = useState(false);
  const [manualChecklistState, setManualChecklistState] = useState<Record<string, boolean>>(
    () => Object.fromEntries(manualChecklistItems.map((item) => [item, false]))
  );
  const [manualChecklistReasons, setManualChecklistReasons] = useState<Record<string, string>>(
    () => Object.fromEntries(manualChecklistItems.map((item) => [item, ""]))
  );
  const changeFormInputRef = useRef<HTMLInputElement | null>(null);
  const mopScrollRef = useRef<HTMLPreElement | null>(null);
  const notesScrollRef = useRef<HTMLPreElement | null>(null);
  const [showMopScrollTop, setShowMopScrollTop] = useState(false);
  const [showNotesScrollTop, setShowNotesScrollTop] = useState(false);
  const toValues = useMemo(() => parsePocValues(toRecipients), [toRecipients]);
  const ccValues = useMemo(() => parsePocValues(ccRecipients), [ccRecipients]);
  const bccValues = useMemo(() => parsePocValues(bccRecipients), [bccRecipients]);
  const pocValues = toValues;
  const isFirewallChange = changeType === "Firewall";
  const apiBasePath = flow === "ipcentre" ? "/change-management/ipcentre" : "/change-management";
  const flowChangeTypeOptions = flow === "ipcentre" ? ipcentreChangeTypeOptions : remedyChangeTypeOptions;
  const effectiveDescription = useMemo(() => {
    const trimmedDescription = description.trim();
    const trimmedRegion = flow === "ipcentre" ? region.trim() : "";
    const recipientInstructions = [
      "Communication Plan Recipients (authoritative user input):",
      `To: ${toValues.join("; ") || "None provided"}`,
      `Cc: ${ccValues.join("; ") || "None provided"}`,
      `Bcc: ${bccValues.join("; ") || "None provided"}`,
      "In the Communication Plan, list To, Cc, and Bcc separately using only the exact recipients above.",
      "Keep each recipient in its entered role. Do not merge Cc or Bcc into To or Point of Contact.",
      "If a recipient field is empty, state None provided; do not infer recipients from Point of Contact, change text, templates, or historical examples.",
      "These recipient assignments override conflicting recipient details in change text, templates, historical examples, and any previous MOP.",
    ].join("\n");
    return [
      trimmedRegion ? `Region: ${trimmedRegion}` : "",
      trimmedDescription,
      recipientInstructions,
    ].filter(Boolean).join("\n\n");
  }, [bccValues, ccValues, description, flow, region, toValues]);
  // Both flow panels stay mounted at once (visibility is toggled via CSS), so
  // element ids/names/label targets must be unique per flow. Without this,
  // duplicate radio "name" attributes (e.g. changeActionType) are treated as
  // one native radio group across both panels, which can silently swallow
  // Accept/Modify/Reject clicks.
  const uid = (base: string) => `${base}-${flow}`;

  const missingRequiredFields = useMemo(() => {
    const missing: string[] = [];
    if (summary.trim().length === 0) {
      missing.push("Change Summary");
    }
    if (toValues.length === 0) {
      missing.push("To");
    }
    if (!isFirewallChange && description.trim().length === 0) {
      missing.push("Change Body");
    }
    return missing;
  }, [description, isFirewallChange, summary, toValues]);

  const canSubmit = missingRequiredFields.length === 0;
  const showValidationErrors = hasTriedGenerate && !canSubmit;
  const isSummaryMissing = showValidationErrors && summary.trim().length === 0;
  const isDescriptionMissing = showValidationErrors && !isFirewallChange && description.trim().length === 0;
  const isToMissing = showValidationErrors && toValues.length === 0;

  const sections = useMemo(() => {
    if (!result) {
      return { mopContent: "", implementerNotes: "" };
    }

    if (result.implementer_notes?.trim()) {
      return {
        mopContent: result.mop.trim(),
        implementerNotes: result.implementer_notes.trim(),
      };
    }

    return splitMopSections(result.mop ?? "");
  }, [result]);
  const confidenceScore = useMemo(
    () => (result ? `${result.confidence.score.toFixed(2)}% (${result.confidence.label})` : "N/A"),
    [result]
  );
  const structureScore = useMemo(
    () => (result ? `${result.structure.score.toFixed(2)}%` : "N/A"),
    [result]
  );
  const rightPanelTips = result?.confidence.improvement_tips ?? [];
  const rightPanelMatches = result?.top_retrieval_matches ?? [];
  const aiReviewChecklist = result?.ai_review_checklist ?? [];

  const previewFileName = useMemo(() => {
    const safeSummary = summary.slice(0, 30).replace(/[^\w\s-]/g, "").trim() || "MOP";
    return `MOP_${safeSummary}_${new Date().toISOString().split("T")[0]}`;
  }, [summary]);

  // Same renderer the download and new-tab preview use, so the embedded
  // document matches the .docx the user ends up saving.
  const documentPreviewHtml = useMemo(() => {
    if (flow !== "ipcentre" || !result?.mop?.trim()) {
      return "";
    }
    return buildMopPreviewHtml(previewFileName, sections.mopContent);
  }, [flow, previewFileName, result, sections.mopContent]);

  const showDocumentPreview = flow === "ipcentre" && previewMode === "document" && Boolean(documentPreviewHtml);

  useEffect(() => {
    if (!copyStatus) {
      return;
    }

    const timer = window.setTimeout(() => {
      setCopyStatus("");
    }, 2000);

    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  // Reveal a small "Scroll to top" button once the reader has scrolled a bit
  // into a long MOP/Implementer Notes box, since those boxes are capped at a
  // fixed height and scroll internally.
  const SCROLL_TOP_BUTTON_THRESHOLD = 120;

  function handleMopScroll(event: UIEvent<HTMLPreElement>) {
    setShowMopScrollTop(event.currentTarget.scrollTop > SCROLL_TOP_BUTTON_THRESHOLD);
  }

  function handleNotesScroll(event: UIEvent<HTMLPreElement>) {
    setShowNotesScrollTop(event.currentTarget.scrollTop > SCROLL_TOP_BUTTON_THRESHOLD);
  }

  function scrollMopToTop() {
    mopScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function scrollNotesToTop() {
    notesScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function onCopyMop() {
    if (!result?.mop?.trim()) {
      setCopyStatus("Nothing to copy yet.");
      return;
    }

    try {
      await navigator.clipboard.writeText(sections.mopContent);
      setCopyStatus("MOP copied.");
    } catch {
      setCopyStatus("Copy failed. Please copy manually.");
    }
  }

  async function onDownloadMop() {
    if (!result?.mop?.trim()) {
      setStatus("Nothing to download yet.");
      return;
    }

    const mopText = sections.mopContent;
    const safeSummary = summary.slice(0, 30).replace(/[^\w\s-]/g, "").trim() || "MOP";
    const dateStamp = new Date().toISOString().split("T")[0];

    if (flow === "ipcentre") {
      try {
        const fileName = `${previewFileName}.docx`;
        const response = await fetch(`${apiBasePath}/mop-to-docx`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            mop: mopText,
            implementer_notes: result.implementer_notes,
            summary: summary.trim(),
            include_implementer_notes: false
          })
        });
        if (!response.ok) {
          throw new Error("Unable to render the MOP DOCX.");
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const element = document.createElement("a");
        element.setAttribute("href", url);
        element.setAttribute("download", fileName);
        element.style.display = "none";
        document.body.appendChild(element);
        element.click();
        document.body.removeChild(element);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        setStatus("Failed to build the DOCX download.");
      }
      return;
    }

    const fileName = `MOP_${safeSummary}_${dateStamp}.txt`;
    const element = document.createElement("a");
    element.setAttribute("href", `data:text/plain;charset=utf-8,${encodeURIComponent(mopText)}`);
    element.setAttribute("download", fileName);
    element.style.display = "none";
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  }

  function onViewMop() {
    if (!result?.mop?.trim()) {
      setStatus("Nothing to view yet.");
      return;
    }

    const previewHtml = documentPreviewHtml || buildMopPreviewHtml(previewFileName, sections.mopContent);
    const blob = new Blob([previewHtml], { type: "text/html" });
    const url = URL.createObjectURL(blob);

    // `window.open()` is treated as a script-initiated popup and gets
    // silently blocked by strict/enterprise popup blockers even on a direct
    // click. An anchor click with target="_blank" is treated as a normal
    // link navigation, so it opens reliably in the same environments.
    const element = document.createElement("a");
    element.setAttribute("href", url);
    element.setAttribute("target", "_blank");
    element.setAttribute("rel", "noopener noreferrer");
    element.style.display = "none";
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function onGenerateMop() {
    setHasTriedGenerate(true);
    if (!canSubmit) {
      setStatus(`Please fill required fields: ${missingRequiredFields.join(", ")}.`);
      return;
    }

    setLoading(true);
    setStatus("Generating MOP...");
    setResult(null);

    try {
      const commonPayload = {
        summary: summary.trim(),
        description: effectiveDescription,
        template: template.trim() || undefined,
        poc: pocValues,
        to: toValues,
        cc: ccValues,
        bcc: bccValues,
        change_type: changeType,
        business_justification: flow === "ipcentre" ? businessJustification.trim() : undefined,
      };

      let response: Response;
      if (isFirewallChange) {
        const formData = new FormData();
        formData.append("summary", commonPayload.summary);
        formData.append("description", commonPayload.description);
        formData.append("template", commonPayload.template ?? "");
        formData.append("poc", JSON.stringify(commonPayload.poc));
        formData.append("to", JSON.stringify(commonPayload.to));
        formData.append("cc", JSON.stringify(commonPayload.cc));
        formData.append("bcc", JSON.stringify(commonPayload.bcc));
        formData.append("change_type", commonPayload.change_type);
        if (changeFormFile) {
          formData.append("change_form", JSON.stringify(getChangeFormMetadata(changeFormFile) ?? {}));
          formData.append("change_form_file", changeFormFile);
        }

        response = await fetch(`${apiBasePath}/generate-mop`, {
          method: "POST",
          body: formData,
        });
      } else {
        response = await fetch(`${apiBasePath}/generate-mop`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(commonPayload)
        });
      }

      if (!response.ok) {
        const errorPayload = (await response.json().catch(() => null)) as { error?: string; details?: string } | null;
        throw new Error(errorPayload?.error ?? `API request failed with status ${response.status}`);
      }

      const data = (await response.json()) as Partial<MOPResponse>;
      setResult(normalizeMopResponse(data));
      setSubmissionRecord(null);
      setHasTriedGenerate(false);
      setStatus(
        flow === "ipcentre"
          ? "MOP generated successfully. You can preview or download it below."
          : "MOP generated successfully. You can download it below."
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to generate MOP.");
    } finally {
      setLoading(false);
    }
  }

  async function onSubmitMopAction() {
    if (!result) {
      setStatus("Generate a MOP before submitting feedback.");
      return;
    }

    const basePayload = {
      summary: summary.trim(),
      description: effectiveDescription,
      template: template.trim() || undefined,
      poc: pocValues,
      to: toValues,
      cc: ccValues,
      bcc: bccValues,
      change_type: changeType,
      change_form: isFirewallChange ? getChangeFormMetadata(changeFormFile) : undefined,
      business_justification: flow === "ipcentre" ? businessJustification.trim() : undefined,
      action: actionType,
      current_mop: sections.mopContent,
      current_implementer_notes: sections.implementerNotes,
      feedback: feedbackText.trim(),
      modified_mop: modifiedMop.trim(),
      rating,
    };

    if (actionType === "accept") {
      setFeedbackSubmitting(true);
      setStatus("Submitting MOP acceptance...");

      try {
        const response = await fetch(`${apiBasePath}/mop-feedback-log`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(basePayload)
        });

        if (!response.ok) {
          const errorPayload = (await response.json().catch(() => null)) as { detail?: string; error?: string } | null;
          throw new Error(errorPayload?.detail ?? errorPayload?.error ?? `API request failed with status ${response.status}`);
        }

        setSubmissionRecord({
          action: "accept",
          payload: basePayload,
          postSubmission: [
            "Acceptance logged through backend feedback endpoint",
            "Available for audit, analytics, and downstream integration"
          ]
        });
        setStatus("MOP acceptance submitted.");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Failed to submit MOP acceptance.");
      } finally {
        setFeedbackSubmitting(false);
      }
      return;
    }

    if (actionType === "reject") {
      if (!feedbackText.trim()) {
        setStatus("Please provide rejection reason or missing context.");
        return;
      }

      setFeedbackSubmitting(true);
      setStatus("Submitting MOP rejection...");

      try {
        const response = await fetch(`${apiBasePath}/mop-feedback-log`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(basePayload)
        });

        if (!response.ok) {
          const errorPayload = (await response.json().catch(() => null)) as { detail?: string; error?: string } | null;
          throw new Error(errorPayload?.detail ?? errorPayload?.error ?? `API request failed with status ${response.status}`);
        }

        setSubmissionRecord({
          action: "reject",
          payload: basePayload,
          postSubmission: [
            "Rejection logged through backend feedback endpoint",
            "Ready for retrieval, template, and prompt quality review"
          ]
        });
        setStatus("MOP rejection submitted.");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Failed to submit MOP rejection.");
      } finally {
        setFeedbackSubmitting(false);
      }
      return;
    }

    const modificationRequest = modifiedMop.trim() || feedbackText.trim();
    if (!modificationRequest) {
      setStatus("Please describe the requested MOP modification.");
      return;
    }

    setFeedbackSubmitting(true);
    setStatus("Applying requested MOP modifications...");

    try {
      const response = await fetch(`${apiBasePath}/mop-feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(basePayload)
      });

      if (!response.ok) {
        const errorPayload = (await response.json().catch(() => null)) as { detail?: string; error?: string } | null;
        throw new Error(errorPayload?.detail ?? errorPayload?.error ?? `API request failed with status ${response.status}`);
      }

      const data = (await response.json()) as Partial<MOPResponse>;
      const normalized = normalizeMopResponse(data);
      setResult((previous) => (previous ? mergeModifiedMopResponse(previous, normalized) : normalized));
      setSubmissionRecord({
        action: "modify",
        payload: basePayload,
        postSubmission: [
          "Modification request sent to backend revision flow",
          "Updated MOP returned and rendered immediately"
        ]
      });
      setStatus("MOP updated based on the requested modification.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to apply MOP modification.");
    } finally {
      setFeedbackSubmitting(false);
    }
  }

  return (
    <div className="page-shell" style={{ display: visible ? undefined : "none" }}>
      <div className="dashboard-grid change-grid">
        <section className="input-panel" aria-labelledby={uid("change-input-title")}>
          <header className="panel-header">
            <h1 id={uid("change-input-title")}>Change Request Assistant</h1>
          </header>

          <section className="block" aria-labelledby={uid("change-form-title")}>
            <h2 id={uid("change-form-title")}>Change Inputs</h2>
            <p className="required-legend"><span className="required-mark" aria-hidden="true">*</span> Required fields</p>

            <div className="field-group">
              <label htmlFor={uid("changeType")}>Change Type</label>
              <select
                id={uid("changeType")}
                name={uid("changeType")}
                value={changeType}
                onChange={(event) => setChangeType(event.target.value as ChangeType)}
              >
                {flowChangeTypeOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            {isFirewallChange ? (
              <>
                <div className="field-group">
                  <label htmlFor={uid("changeFormFile")}>Change Form (Excel) (Optional)</label>
                  <div className="file-upload-row">
                    <button
                      type="button"
                      className="file-picker-btn"
                      onClick={() => changeFormInputRef.current?.click()}
                    >
                      Choose File
                    </button>
                    <span className="file-selected-name">
                      {changeFormFile ? changeFormFile.name : "No file chosen"}
                    </span>
                    {changeFormFile ? (
                      <button
                        type="button"
                        className="file-clear-btn"
                        onClick={() => {
                          setChangeFormFile(null);
                          if (changeFormInputRef.current) {
                            changeFormInputRef.current.value = "";
                          }
                        }}
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                  <input
                    ref={changeFormInputRef}
                    id={uid("changeFormFile")}
                    name={uid("changeFormFile")}
                    type="file"
                    accept=".xlsx,.xls"
                    className="file-input-hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      if (!file) {
                        setChangeFormFile(null);
                        return;
                      }
                      if (!isExcelFile(file)) {
                        setChangeFormFile(null);
                        setStatus("Please upload a valid Excel file (.xlsx or .xls).");
                        return;
                      }
                      setStatus("");
                      setChangeFormFile(file);
                    }}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor={uid("changeSummary")}>Change Summary <span className="required-mark" aria-hidden="true">*</span></label>
                  <textarea
                    id={uid("changeSummary")}
                    name={uid("changeSummary")}
                    rows={3}
                    className={isSummaryMissing ? "input-invalid" : undefined}
                    aria-invalid={isSummaryMissing}
                    required
                    aria-required="true"
                    value={summary}
                    onChange={(event) => setSummary(event.target.value)}
                    placeholder="Brief change overview"
                  />
                  {isSummaryMissing ? <small className="field-error">Change Summary is required.</small> : null}
                </div>
              </>
            ) : (
              <>
                <div className="field-group">
                  <label htmlFor={uid("changeSummary")}>Change Summary <span className="required-mark" aria-hidden="true">*</span></label>
                  <textarea
                    id={uid("changeSummary")}
                    name={uid("changeSummary")}
                    rows={3}
                    className={isSummaryMissing ? "input-invalid" : undefined}
                    aria-invalid={isSummaryMissing}
                    required
                    aria-required="true"
                    value={summary}
                    onChange={(event) => setSummary(event.target.value)}
                    placeholder="Brief change overview"
                  />
                  {isSummaryMissing ? <small className="field-error">Change Summary is required.</small> : null}
                </div>

                <section className="block disclaimer-block" aria-label="Sensitive information warning">
                  <p className="disclaimer-text">
                    <strong>Do not upload or enter configuration details, API keys, credentials, or any other sensitive information here.</strong>
                  </p>
                </section>

                <div className="field-group">
                  <label htmlFor={uid("changeDescription")}>Change Body <span className="required-mark" aria-hidden="true">*</span></label>
                  <textarea
                    id={uid("changeDescription")}
                    name={uid("changeDescription")}
                    rows={16}
                    className={isDescriptionMissing ? "input-invalid" : undefined}
                    aria-invalid={isDescriptionMissing}
                    required
                    aria-required="true"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Detailed change request body"
                  />
                  {isDescriptionMissing ? <small className="field-error">Change Body is required.</small> : null}
                </div>
              </>
            )}

            {flow === "ipcentre" ? (
              <div className="field-group">
                <label htmlFor={uid("businessJustification")}>Business Justification</label>
                <textarea
                  id={uid("businessJustification")}
                  name={uid("businessJustification")}
                  rows={4}
                  value={businessJustification}
                  onChange={(event) => setBusinessJustification(event.target.value)}
                  placeholder="Why is this change needed?"
                />
              </div>
            ) : null}

            {flow === "ipcentre" ? (
              <div className="field-group">
                <label htmlFor={uid("changeRegion")}>Region (Optional)</label>
                <input
                  id={uid("changeRegion")}
                  name={uid("changeRegion")}
                  type="text"
                  value={region}
                  onChange={(event) => setRegion(event.target.value)}
                  placeholder="e.g., CHI, BRO, AEA, FRL"
                />
              </div>
            ) : (
              <div className="field-group">
                <label htmlFor={uid("changeTemplate")}>Template (Optional)</label>
                <textarea
                  id={uid("changeTemplate")}
                  name={uid("changeTemplate")}
                  rows={5}
                  value={template}
                  onChange={(event) => setTemplate(event.target.value)}
                  placeholder="Paste a preferred MOP template. Leave blank to use General."
                />
              </div>
            )}

            <div className="field-group">
              <label htmlFor={uid("changeTo")}>To <span className="required-mark" aria-hidden="true">*</span></label>
              <input
                id={uid("changeTo")}
                name={uid("changeTo")}
                type="text"
                className={isToMissing ? "input-invalid" : undefined}
                aria-invalid={isToMissing}
                required
                aria-required="true"
                value={toRecipients}
                onChange={(event) => setToRecipients(event.target.value)}
                placeholder="Enter recipient email address(es)"
              />
              {isToMissing ? <small className="field-error">At least one To recipient is required.</small> : null}
            </div>

            <div className="field-group">
              <label htmlFor={uid("changeCc")}>Cc</label>
              <input
                id={uid("changeCc")}
                name={uid("changeCc")}
                type="text"
                value={ccRecipients}
                onChange={(event) => setCcRecipients(event.target.value)}
                placeholder="Enter Cc email address(es), if needed"
              />
            </div>

            <div className="field-group">
              <label htmlFor={uid("changeBcc")}>Bcc</label>
              <input
                id={uid("changeBcc")}
                name={uid("changeBcc")}
                type="text"
                value={bccRecipients}
                onChange={(event) => setBccRecipients(event.target.value)}
                placeholder="Enter Bcc email address(es), if needed"
              />
            </div>

          </section>

          <div className="action-row">
            <button type="button" onClick={onGenerateMop} disabled={loading}>
              {loading ? "Generating MOP..." : "Generate MOP"}
            </button>
          </div>

          <p className="status" aria-live="polite">
            {status}
          </p>

          <div className="output-cards">
            <section className="block mop-card" aria-labelledby={uid("mop-title")}>
              <div className="mop-header-row">
                <h2 id={uid("mop-title")}>SECTION 1: MOP</h2>
                <div className="mop-header-actions">
                  {copyStatus ? <span className="copy-toast">{copyStatus}</span> : null}
                  {flow === "ipcentre" ? (
                    <div className="mop-view-toggle" role="group" aria-label="MOP view mode">
                      <button
                        type="button"
                        onClick={() => setPreviewMode("document")}
                        disabled={!result || loading || feedbackSubmitting}
                        aria-pressed={previewMode === "document"}
                        title="Show the Word document preview"
                        style={{
                          padding: "4px 10px",
                          fontSize: "0.75rem",
                          border: "1px solid #b9c4d0",
                          borderRadius: "4px 0 0 4px",
                          background: previewMode === "document" ? "#1e3a5f" : "#fff",
                          color: previewMode === "document" ? "#fff" : "#1f2937",
                          cursor: "pointer"
                        }}
                      >
                        Document
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode("text")}
                        disabled={!result || loading || feedbackSubmitting}
                        aria-pressed={previewMode === "text"}
                        title="Show the raw MOP text"
                        style={{
                          padding: "4px 10px",
                          fontSize: "0.75rem",
                          border: "1px solid #b9c4d0",
                          borderLeft: "none",
                          borderRadius: "0 4px 4px 0",
                          background: previewMode === "text" ? "#1e3a5f" : "#fff",
                          color: previewMode === "text" ? "#fff" : "#1f2937",
                          cursor: "pointer"
                        }}
                      >
                        Text
                      </button>
                    </div>
                  ) : null}
                  {flow === "ipcentre" ? (
                    <button
                      type="button"
                      className="copy-btn"
                      onClick={onViewMop}
                      disabled={!result || loading || feedbackSubmitting}
                      aria-label="View MOP preview"
                      title="View MOP preview"
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icon-btn-svg">
                        <path d="M12 5c-7 0-10 7-10 7s3 7 10 7 10-7 10-7-3-7-10-7Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm0-2.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
                      </svg>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="copy-btn"
                    onClick={onCopyMop}
                    disabled={!result || loading || feedbackSubmitting}
                    aria-label="Copy MOP"
                    title="Copy MOP"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icon-btn-svg">
                      <path d="M16 1H4C2.9 1 2 1.9 2 3V17H4V3H16V1ZM19 5H8C6.9 5 6 5.9 6 7V21C6 22.1 6.9 23 8 23H19C20.1 23 21 22.1 21 21V7C21 5.9 20.1 5 19 5ZM19 21H8V7H19V21Z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="copy-btn"
                    onClick={onDownloadMop}
                    disabled={!result || loading || feedbackSubmitting}
                    aria-label={flow === "ipcentre" ? "Download MOP as DOCX file" : "Download MOP as text file"}
                    title={flow === "ipcentre" ? "Download MOP as DOCX file" : "Download MOP as text file"}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icon-btn-svg">
                      <path d="M5 20H19V18H5V20ZM19 9H15V3H9V9H5L12 16L19 9Z" />
                    </svg>
                  </button>
                </div>
              </div>
              {showDocumentPreview ? (
                <iframe
                  title="Generated MOP document preview"
                  srcDoc={documentPreviewHtml}
                  // Generated markup only; no scripts needed, so keep it fully sandboxed.
                  sandbox=""
                  className="mop-doc-preview"
                  style={{
                    width: "100%",
                    height: "560px",
                    border: "1px solid #d5dbe3",
                    borderRadius: "6px",
                    background: "#fff",
                    display: "block"
                  }}
                />
              ) : (
                <div className="scroll-box-wrap">
                  <pre className="formatted-output mop-scroll" ref={mopScrollRef} onScroll={handleMopScroll}>
                    {result
                      ? sections.mopContent
                      : flow === "ipcentre"
                        ? "No MOP generated yet. Click Generate MOP to build the document."
                        : "No MOP generated yet."}
                  </pre>
                  {showMopScrollTop ? (
                    <button
                      type="button"
                      className="scroll-top-btn"
                      onClick={scrollMopToTop}
                      aria-label="Scroll to top of MOP"
                      title="Scroll to top"
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icon-btn-svg">
                        <path d="M12 6.5 5 13.5l1.4 1.4L11 10.3V19h2v-8.7l4.6 4.6L19 13.5z" />
                      </svg>
                    </button>
                  ) : null}
                </div>
              )}
            </section>

            <section className="block mop-card" aria-labelledby={uid("notes-title")}>
              <h2 id={uid("notes-title")}>SECTION 2: Implementer Notes</h2>
              <div className="scroll-box-wrap">
                <pre
                  className="formatted-output mop-scroll notes-scroll"
                  ref={notesScrollRef}
                  onScroll={handleNotesScroll}
                >
                  {result ? sections.implementerNotes : "No implementer notes available yet."}
                </pre>
                {showNotesScrollTop ? (
                  <button
                    type="button"
                    className="scroll-top-btn"
                    onClick={scrollNotesToTop}
                    aria-label="Scroll to top of Implementer Notes"
                    title="Scroll to top"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="icon-btn-svg">
                      <path d="M12 6.5 5 13.5l1.4 1.4L11 10.3V19h2v-8.7l4.6 4.6L19 13.5z" />
                    </svg>
                  </button>
                ) : null}
              </div>
            </section>

            <section className="block mop-card" aria-labelledby={uid("ai-reviewed-checklist-title")}>
              <h2 id={uid("ai-reviewed-checklist-title")}>AI Reviewed Checklist</h2>
              {aiReviewChecklist.length > 0 ? (
                <div className="ai-checklist-list">
                  {aiReviewChecklist.map((item, idx) => {
                    const status = normalizeChecklistStatus(item.status);
                    return (
                      <div className="ai-checklist-item" key={`${idx}-${item.item}`}>
                        <div className="ai-checklist-item-header">
                          <strong>{item.item}</strong>
                          <span className={`ai-checklist-badge ai-checklist-badge-${status}`}>
                            {formatChecklistStatus(item.status)}
                          </span>
                        </div>
                        {item.rationale ? <p className="ai-checklist-rationale">{item.rationale}</p> : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p>Generate MOP to view AI checklist.</p>
              )}
            </section>
          </div>
        </section>

        <section className="input-panel" aria-labelledby={uid("change-output-title")}>
          <header className="panel-header">
            <h1 id={uid("change-output-title")}>Confidence & Retrieval Insights</h1>
          </header>

          <section className="block" aria-labelledby={uid("change-confidence-title")}>
            <h2 id={uid("change-confidence-title")}>Confidence Score</h2>
            <div className="confidence-hero">{confidenceScore}</div>
            <div className="confidence-breakdown">
              <p>
                <strong>Structure Validation:</strong> {structureScore}
              </p>
              <p>
                <strong>Sections Found:</strong>{" "}
                {result ? `${result.structure.sections_found}/${result.structure.sections_expected}` : "N/A"}
              </p>
            </div>
          </section>

          <section className="block" aria-labelledby={uid("confidence-tips-title")}>
            <h2 id={uid("confidence-tips-title")}>How to Increase Confidence</h2>
            <div className="confidence-tips">
              {rightPanelTips.length > 0 ? (
                <ul className="list-spacing">
                  {rightPanelTips.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              ) : (
                <p>No improvement tips available yet.</p>
              )}
            </div>
          </section>

          <section className="block" aria-labelledby={uid("retrieval-matches-title")}>
            <h2 id={uid("retrieval-matches-title")}>Top 3 Retrieval Change Requests</h2>
            <div className="retrieval-block">
              {rightPanelMatches.length > 0 ? (
                <div className="retrieval-list">
                  {rightPanelMatches.map((match, idx) => (
                    <div className="retrieval-item" key={`${idx}-${match.section}-${match.score}`}>
                      <p className="retrieval-item-heading">
                        <span className="retrieval-rank">#{idx + 1}</span> {match.score.toFixed(2)}% • {match.section} • {match.change_type}
                      </p>
                      <p><strong>CRQ Number:</strong> {match.change_id}</p>
                      <p><strong>Change Description:</strong> {match.snippet}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No retrieval matches available yet.</p>
              )}
            </div>
          </section>

          <section className="block" aria-labelledby={uid("manual-checklist-title")}>
            <h2 id={uid("manual-checklist-title")}>Manual Checklist: STEP ZERO</h2>
            <div className="confidence-reasons">
              <div className="manual-checklist-list">
                {manualChecklistItems.map((item) => {
                  const isChecked = Boolean(manualChecklistState[item]);
                  const needsAnalysis = !checklistItemsWithoutAnalysis.has(item);

                  return (
                    <div className="manual-checklist-item" key={item}>
                      <label className="manual-checklist-label">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(event) =>
                            setManualChecklistState((previous) => ({
                              ...previous,
                              [item]: event.target.checked
                            }))
                          }
                        />
                        <span>{item}</span>
                      </label>
                      {needsAnalysis && !isChecked ? (
                        <textarea
                          rows={2}
                          value={manualChecklistReasons[item] ?? ""}
                          onChange={(event) =>
                            setManualChecklistReasons((previous) => ({
                              ...previous,
                              [item]: event.target.value
                            }))
                          }
                          placeholder="Engineer analysis: why this checklist item is not checked"
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </section>
      </div>

      <section className="input-panel" aria-labelledby={uid("change-feedback-title")}>
        <header className="panel-header">
          <h1 id={uid("change-feedback-title")}>Your Action</h1>
        </header>

        <section className="block" aria-labelledby={uid("change-feedback-action-title")}>
          <h2 id={uid("change-feedback-action-title")}>Choose MOP Outcome</h2>
          <div className="radio-column" role="radiogroup" aria-label="MOP Action">
            <label>
              <input
                type="radio"
                name={uid("changeActionType")}
                value="accept"
                checked={actionType === "accept"}
                onChange={(event) => setActionType(event.target.value as ActionType)}
              />
              Accept MOP
            </label>
            <label>
              <input
                type="radio"
                name={uid("changeActionType")}
                value="modify"
                checked={actionType === "modify"}
                onChange={(event) => setActionType(event.target.value as ActionType)}
              />
              Modify MOP
            </label>
            <label>
              <input
                type="radio"
                name={uid("changeActionType")}
                value="reject"
                checked={actionType === "reject"}
                onChange={(event) => setActionType(event.target.value as ActionType)}
              />
              Reject MOP
            </label>
          </div>
        </section>

        <section className="block" aria-labelledby={uid("change-modify-title")}>
          <h2 id={uid("change-modify-title")}>Modification Request (if applicable)</h2>
          <textarea
            rows={5}
            value={modifiedMop}
            onChange={(event) => setModifiedMop(event.target.value)}
            placeholder="Describe what should change in the MOP, for example add pre-checks, adjust rollback, or preserve exact wording."
            disabled={actionType !== "modify" || feedbackSubmitting}
          />
        </section>

        <section className="block" aria-labelledby={uid("change-feedback-text-title")}>
          <h2 id={uid("change-feedback-text-title")}>Feedback</h2>
          <div className="field-group">
            <label htmlFor={uid("changeFeedbackText")}>What was wrong, missing, or needs improvement?</label>
            <textarea
              id={uid("changeFeedbackText")}
              rows={4}
              value={feedbackText}
              onChange={(event) => setFeedbackText(event.target.value)}
              placeholder="Capture missing details, structure issues, or reasons for rejection."
              disabled={feedbackSubmitting}
            />
          </div>

          <div className="field-group">
            <label>Was the MOP useful?</label>
            <div className="stars" role="radiogroup" aria-label="MOP rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={value <= rating ? "star active" : "star"}
                  onClick={() => setRating(value)}
                  aria-label={`Rate ${value} out of 5`}
                  disabled={feedbackSubmitting}
                >
                  {value <= rating ? "★" : "☆"}
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="action-row">
          <button type="button" onClick={onSubmitMopAction} disabled={loading || feedbackSubmitting || !result}>
            {feedbackSubmitting ? "Updating MOP..." : "Submit Feedback and Update"}
          </button>
        </div>

        {submissionRecord ? (
          <section className="block" aria-labelledby={uid("change-post-title")}>
            <h2 id={uid("change-post-title")}>Post-Submission Behavior</h2>
            <p className="inline-title">Action: {submissionRecord.action.toUpperCase()}</p>
            <ul className="list-spacing">
              {submissionRecord.postSubmission.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <pre className="payload-preview">{JSON.stringify(submissionRecord.payload, null, 2)}</pre>
          </section>
        ) : null}
      </section>
    </div>
  );
}

function ChangeRequestUI() {
  const [activeFlow, setActiveFlow] = useState<ChangeFlow>("remedy");

  return (
    <div>
      <div className="flow-tabs-wrap">
        <nav className="module-tabs flow-tabs" aria-label="Change request flows">
          <button
            type="button"
            className={activeFlow === "remedy" ? "tab-button active" : "tab-button"}
            onClick={() => setActiveFlow("remedy")}
          >
            Remedy
          </button>
          <button
            type="button"
            className={activeFlow === "ipcentre" ? "tab-button active" : "tab-button"}
            onClick={() => setActiveFlow("ipcentre")}
          >
            IPCentre
          </button>
        </nav>
      </div>
      <FlowPanel flow="remedy" visible={activeFlow === "remedy"} />
      <FlowPanel flow="ipcentre" visible={activeFlow === "ipcentre"} />
    </div>
  );
}

export default ChangeRequestUI;
