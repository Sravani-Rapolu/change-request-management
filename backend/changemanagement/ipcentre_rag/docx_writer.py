"""Step 7 of ipcentre mops.docx: generate the final Word (MOP) document."""

import re
from io import BytesIO
from pathlib import Path

from docx import Document
from docx.shared import Pt, RGBColor

from .config import GENERATED_MOP_DOCX

TEMPLATE_DOCX = Path(__file__).resolve().parent.parent / "templates" / "AMS_Integrate SD-WAN Hubs with ISE for AAA.docx"

SECTION_TITLES = [
    ("description", "Change Description"),
    ("risk_assessment", "Risk Assessment"),
    ("pre_checks", "Pre-Checks"),
    ("implementation_steps", "Implementation Plan"),
    ("communication_plan", "Communication Plan"),
    ("backout_plan", "Backout Plan"),
    ("validation_plan", "Validation Plan"),
]

# The LLM does not generate a communication plan, so the template supplies a default.
COMMUNICATION_PLACEHOLDER = "To be confirmed with change requester / POC."


_INLINE_TOKEN_RE = re.compile(r"(\*\*.+?\*\*|`[^`]+`|(?<!\*)\*(?!\*).+?(?<!\*)\*(?!\*))")


def _add_inline_runs(paragraph, text: str) -> None:
    """Render **bold**, *italic*, and `code` spans as actual Word formatting instead of plain text."""
    for token in _INLINE_TOKEN_RE.split(text or ""):
        if not token:
            continue
        if token.startswith("**") and token.endswith("**") and len(token) > 4:
            paragraph.add_run(token[2:-2]).bold = True
        elif token.startswith("`") and token.endswith("`") and len(token) > 2:
            run = paragraph.add_run(token[1:-1])
            run.font.name = "Consolas"
        elif token.startswith("*") and token.endswith("*") and len(token) > 2:
            paragraph.add_run(token[1:-1]).italic = True
        else:
            paragraph.add_run(token)


def _add_styled_paragraph(
    document: Document,
    text: str,
    style: str,
    bold_prefix: str = "",
    regular_text: bool = False,
) -> None:
    paragraph = document.add_paragraph()
    has_style = True
    try:
        paragraph.style = style
    except KeyError:
        has_style = False
    if style == "List Bullet" and not has_style:
        paragraph.paragraph_format.left_indent = Pt(18)
        paragraph.paragraph_format.first_line_indent = Pt(-9)
        paragraph.add_run("\u2022 ")
    if bold_prefix:
        paragraph.add_run(bold_prefix).bold = True
    content_start = len(paragraph.runs)
    _add_inline_runs(paragraph, text)
    if regular_text:
        for run in paragraph.runs[content_start:]:
            run.bold = False


def _add_heading(document: Document, text: str, level: int):
    heading = document.add_heading(text, level=level)
    for run in heading.runs:
        run.bold = True
    return heading


def _add_list_or_text(document: Document, value) -> None:
    if isinstance(value, list):
        for item in value:
            _add_styled_paragraph(document, str(item), "List Bullet")
    elif str(value).strip():
        document.add_paragraph(str(value))


def _build_document(change_summary: str, generated: dict) -> Document:
    document = Document()
    title = _add_heading(document, change_summary.strip() or "Method of Procedure (MOP)", level=1)
    title.runs[0].font.size = Pt(18)

    for field, heading in SECTION_TITLES:
        value = generated.get(field, "")
        if not value and field == "communication_plan":
            value = COMMUNICATION_PLACEHOLDER
        _add_heading(document, heading, level=2)
        _add_list_or_text(document, value)

    return document


def generate_word_document(
    change_summary: str,
    generated: dict,
    output_path: Path | None = None,
) -> Path:
    """Create a formatted MOP document and save it as a DOCX file."""
    output_path = output_path or GENERATED_MOP_DOCX
    output_path.parent.mkdir(parents=True, exist_ok=True)
    _build_document(change_summary, generated).save(str(output_path))
    return output_path


def build_word_document_bytes(change_summary: str, generated: dict) -> bytes:
    """Same document as generate_word_document, returned in memory for HTTP download."""
    buffer = BytesIO()
    _build_document(change_summary, generated).save(buffer)
    return buffer.getvalue()


_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")
_BULLET_RE = re.compile(r"^[-*+]\s+(.*)$")
_NUMBERED_RE = re.compile(r"^(\d+[.)])\s+(.*)$")
_STEP_LABEL_RE = re.compile(r"^\*{0,2}(Step\s+\d+(?:\.\d+)*[a-z]?\s*:)\*{0,2}\s*(.*)$", re.IGNORECASE)
_SUMMARY_RE = re.compile(r"^##\s*Change Summary\s*$", re.IGNORECASE)
_STRAY_PART2_RE = re.compile(r"\n*#{1,6}\s*(?:\u26a0\ufe0f?\s*)?PART\s*2\s*:?\s*$", re.IGNORECASE)


def _clean_inline(text: str) -> str:
    """Strip inline markdown emphasis that Word would otherwise show literally."""
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    text = re.sub(r"(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)", r"\1", text)
    return re.sub(r"`([^`]*)`", r"\1", text).strip()


def extract_change_summary(mop_markdown: str) -> str:
    """Pull the summary line out of the '## Change Summary' section."""
    lines = (mop_markdown or "").splitlines()
    for index, line in enumerate(lines):
        if _SUMMARY_RE.match(line.strip()):
            for candidate in lines[index + 1 :]:
                candidate = candidate.strip()
                if candidate.startswith("#"):
                    break
                if candidate:
                    return _clean_inline(candidate)
            break
    return ""


def _is_table_row(line: str) -> bool:
    return line.startswith("|") and line.endswith("|") and line.count("|") >= 2


def _is_table_separator_row(line: str) -> bool:
    cells = [cell.strip() for cell in line.strip("|").split("|")]
    return bool(cells) and all(re.fullmatch(r":?-{1,}:?", cell) for cell in cells)


def _parse_table_row(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip("|").split("|")]


def _add_markdown_table(document: Document, row_lines: list[str]) -> None:
    rows = [_parse_table_row(line) for line in row_lines]
    column_count = max(len(row) for row in rows)
    table = document.add_table(rows=len(rows), cols=column_count)
    try:
        table.style = "Table Grid"
    except KeyError:
        pass
    for row_index, row in enumerate(rows):
        for column_index in range(column_count):
            cell = table.rows[row_index].cells[column_index]
            cell.paragraphs[0].text = ""
            _add_inline_runs(cell.paragraphs[0], row[column_index] if column_index < len(row) else "")
    document.add_paragraph()


def _render_markdown(
    document: Document,
    markdown_text: str,
    plain_lines_as_bullets: bool = False,
    numbered_steps_as_bullets: bool = False,
) -> None:
    lines = (markdown_text or "").splitlines()
    index = 0
    while index < len(lines):
        line = lines[index].strip()

        if not line or set(line) <= {"-", "=", "_"} and len(line) >= 3:
            index += 1
            continue

        if (
            _is_table_row(line)
            and index + 1 < len(lines)
            and _is_table_separator_row(lines[index + 1].strip())
        ):
            table_lines = [line]
            index += 2  # keep the header row, skip the |---|---| separator row
            while index < len(lines) and _is_table_row(lines[index].strip()):
                table_lines.append(lines[index].strip())
                index += 1
            _add_markdown_table(document, table_lines)
            continue

        heading = _HEADING_RE.match(line)
        if heading:
            _add_heading(document, _clean_inline(heading.group(2)), level=min(len(heading.group(1)), 4))
            index += 1
            continue

        bullet = _BULLET_RE.match(line)
        if bullet:
            _add_styled_paragraph(document, bullet.group(1), "List Bullet")
            index += 1
            continue

        numbered = _NUMBERED_RE.match(line)
        if numbered:
            if numbered_steps_as_bullets:
                step_label = _STEP_LABEL_RE.match(numbered.group(2))
                label = step_label.group(1) if step_label else f"Step {numbered.group(1)[:-1]}:"
                text = step_label.group(2) if step_label else numbered.group(2)
                _add_styled_paragraph(
                    document,
                    text,
                    "List Bullet",
                    bold_prefix=f"{label} ",
                    regular_text=True,
                )
            else:
                _add_styled_paragraph(document, numbered.group(2), "List Number")
            index += 1
            continue

        if plain_lines_as_bullets:
            step_label = _STEP_LABEL_RE.match(line)
            if numbered_steps_as_bullets and step_label:
                _add_styled_paragraph(
                    document,
                    step_label.group(2),
                    "List Bullet",
                    bold_prefix=f"{step_label.group(1)} ",
                    regular_text=True,
                )
            else:
                _add_styled_paragraph(document, line, "List Bullet")
        else:
            _add_inline_runs(document.add_paragraph(), line)
        index += 1


def _markdown_sections(markdown_text: str) -> dict[str, str]:
    sections: dict[str, list[str]] = {}
    current_heading = ""
    for line in (markdown_text or "").splitlines():
        heading = _HEADING_RE.match(line.strip())
        if heading:
            current_heading = _clean_inline(heading.group(2)).lower()
            sections.setdefault(current_heading, [])
        elif current_heading:
            sections[current_heading].append(line)
    return {heading: "\n".join(lines).strip() for heading, lines in sections.items()}


def _split_change_description(metadata_text: str) -> tuple[str, str, str]:
    """Pull the plain-text 'Change Description' block out of the metadata section.

    The generator emits this as a bare label (no '##' heading) directly after the
    metadata lines, so it never becomes its own entry in `_markdown_sections`.
    """
    match = re.search(r"(?:^|\n)\s*Change Description\s*\n(.*)", metadata_text, re.IGNORECASE | re.DOTALL)
    if not match:
        return metadata_text, "", ""
    narrative = match.group(1).strip()
    business_match = re.search(
        r"(?:^|\n)\s*Business Justification\s*\n(.*)",
        narrative,
        re.IGNORECASE | re.DOTALL,
    )
    if not business_match:
        return metadata_text[: match.start()].strip(), narrative, ""
    return (
        metadata_text[: match.start()].strip(),
        narrative[: business_match.start()].strip(),
        business_match.group(1).strip(),
    )


def _metadata_values(markdown_text: str) -> dict[str, str]:
    labels = (
        "Customer Name",
        "Change Record/RFC Number",
        "Planned Implementation Date/Time (with Time zone)",
        "Approx Duration of change in hours",
        "MOP Written By",
        "Peer Reviewed By",
        "MOP Written Date",
        "Did MOP was modified",
        "MOP Version",
        "Affected services/CI",
        "Teams and Vendor (if any)",
        "Resource Name (If assigned)",
        "Downtime Required",
        "CRQ/RFC Type",
        "Is Vendor involved in implementation?",
        "Does the change affect a Critical CI or Business service?",
        "How familiar is this type of change?",
        "How complex will it be to (Roll back) back-out the change",
        "Backup type Available",
    )
    values: dict[str, str] = {}
    for line in (markdown_text or "").splitlines():
        stripped = line.strip()
        for label in labels:
            prefix = f"{label}:"
            if stripped.lower().startswith(prefix.lower()):
                values[label] = stripped[len(prefix) :].strip() or "To be confirmed"
                break
    return values


def _set_cell_text(cell, value: str) -> None:
    paragraph = cell.paragraphs[0]
    paragraph.clear()
    paragraph.add_run(value or "To be confirmed").font.color.rgb = RGBColor(0, 0, 0)
    for extra_paragraph in cell.paragraphs[1:]:
        extra_paragraph._element.getparent().remove(extra_paragraph._element)


def _set_table_cell(table, row: int, column: int, value: str) -> None:
    cells = table.rows[row].cells
    if not cells:
        return
    _set_cell_text(cells[min(column, len(cells) - 1)], value)


def _clear_sample_narrative(document: Document, after_table) -> None:
    """Strip every paragraph/table after `after_table`, keeping only the trailing sectPr.

    The template's own sample content (device/IP tables, the literal Implementation
    Plan CLI commands, Communication Plan tables) lives here and must not leak into
    every generated MOP - we rebuild this part as plain text ourselves.
    """
    body = document._element.body
    after_marker = False
    for element in list(body):
        tag = element.tag.rsplit("}", 1)[-1]
        if after_marker and tag in ("p", "tbl"):
            body.remove(element)
        if element is after_table:
            after_marker = True


def _build_template_document(
    mop_markdown: str,
    implementer_notes: str,
    change_summary: str,
    include_implementer_notes: bool,
) -> Document:
    document = Document(str(TEMPLATE_DOCX))
    sections = _markdown_sections(mop_markdown)
    metadata_text, change_description, business_justification = _split_change_description(
        sections.get("change metadata", "")
    )
    metadata = _metadata_values(metadata_text)
    tables = document.tables

    # The template's first paragraph is a static title left over from its source MOP
    # (e.g. "AMS: Integrate SD-WAN Hubs with ISE for AAA") - replace it so the
    # downloaded docx matches the change summary shown in the preview.
    for paragraph in document.paragraphs:
        if paragraph.text.strip():
            if paragraph.runs:
                paragraph.runs[0].text = change_summary
                paragraph.runs[0].bold = True
                for extra_run in paragraph.runs[1:]:
                    extra_run.text = ""
            else:
                paragraph.add_run(change_summary).bold = True
            break

    _set_cell_text(
        tables[1].cell(1, 0),
        change_description or sections.get("change summary", change_summary) or change_summary,
    )
    if len(tables[1].rows) > 3:
        _set_cell_text(tables[1].cell(3, 0), business_justification or "Not specified")
    metadata_cells = (
        (1, 0, "Customer Name"), (1, 1, "Change Record/RFC Number"), (1, 2, "Planned Implementation Date/Time (with Time zone)"),
        (3, 0, "Approx Duration of change in hours"), (3, 1, "MOP Written By"), (3, 2, "Peer Reviewed By"),
        (5, 0, "MOP Written Date"), (5, 1, "Did MOP was modified"), (5, 2, "MOP Version"),
        (7, 0, "Affected services/CI"), (7, 1, "Teams and Vendor (if any)"), (7, 2, "Resource Name (If assigned)"),
    )
    for row, column, label in metadata_cells:
        _set_table_cell(tables[2], row, column, metadata.get(label, "To be confirmed"))

    risk_cells = (
        (1, 0, "Downtime Required"), (1, 1, "CRQ/RFC Type"), (1, 2, "Is Vendor involved in implementation?"),
        (3, 0, "Does the change affect a Critical CI or Business service?"), (3, 1, "How familiar is this type of change?"),
        (3, 2, "How complex will it be to (Roll back) back-out the change"), (5, 0, "Backup type Available"),
    )
    for row, column, label in risk_cells:
        _set_table_cell(tables[4], row, column, metadata.get(label, "To be confirmed"))

    _set_cell_text(tables[5].cell(0, 0), "Additional notes/Comments related to Risk assessment (if any):\n\n" + (implementer_notes or "To be confirmed"))

    # Everything after the risk-notes table (tables[5]) is the template's own sample
    # content (device/IP table, literal Implementation Plan CLI commands, Communication
    # Plan tables) - strip it all and rebuild as plain text, matching other MOPs.
    _clear_sample_narrative(document, tables[5]._element)
    bullet_sections = {"pre-checks", "implementation steps", "communication plan", "validation steps", "backout plan"}
    for heading in ("device details", "pre-checks", "implementation steps", "communication plan", "validation steps", "backout plan"):
        content = sections.get(heading, "")
        if content:
            _add_heading(document, heading.title(), level=2)
            _render_markdown(
                document,
                content,
                plain_lines_as_bullets=heading in bullet_sections,
                numbered_steps_as_bullets=heading == "implementation steps",
            )
    if include_implementer_notes and implementer_notes.strip():
        document.add_page_break()
        _add_heading(document, "Implementer Notes (not part of the final MOP)", level=2)
        _render_markdown(document, implementer_notes)
    return document


def build_docx_from_mop_response(
    mop_markdown: str,
    implementer_notes: str = "",
    change_summary: str = "",
    include_implementer_notes: bool = True,
) -> bytes:
    """Render an already-generated MOP response into the Word template.

    Keeps the downloaded document identical to the reviewed JSON instead of
    re-running the pipeline.
    """
    body = _STRAY_PART2_RE.sub("", mop_markdown or "")
    title_text = change_summary.strip() or extract_change_summary(body) or "Method of Procedure (MOP)"

    if TEMPLATE_DOCX.exists():
        document = _build_template_document(body, implementer_notes, title_text, include_implementer_notes)
    else:
        document = Document()
        title = _add_heading(document, title_text, level=1)
        title.runs[0].font.size = Pt(18)
        _render_markdown(document, body)
        if include_implementer_notes and (implementer_notes or "").strip():
            document.add_page_break()
            _add_heading(document, "Implementer Notes (not part of the final MOP)", level=2)
            _render_markdown(document, implementer_notes)

    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()
