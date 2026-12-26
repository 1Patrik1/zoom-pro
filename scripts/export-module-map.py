#!/usr/bin/env python3
"""
Synchronizuje docs/zoom-pro-mapa-modulu.xlsx do markdown formátu docs/MAPA-MODULU.md.
Umožňuje přehlednou kontrolu stavu modulů pro vývojáře, AI agenty i GitHub.
"""

import os
import zipfile
import xml.etree.ElementTree as ET

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX_PATH = os.path.join(BASE_DIR, 'docs', 'zoom-pro-mapa-modulu.xlsx')
MD_PATH = os.path.join(BASE_DIR, 'docs', 'MAPA-MODULU.md')

def parse_xlsx(xlsx_path):
    z = zipfile.ZipFile(xlsx_path)
    wb_xml = ET.fromstring(z.read('xl/workbook.xml'))
    ns = {'main': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    sheets = [s.attrib['name'] for s in wb_xml.findall('.//main:sheet', ns)]

    shared_strings = []
    if 'xl/sharedStrings.xml' in z.namelist():
        ss_xml = ET.fromstring(z.read('xl/sharedStrings.xml'))
        for si in ss_xml.findall('.//main:si', ns):
            text = ''.join(t.text for t in si.findall('.//main:t', ns) if t.text)
            shared_strings.append(text)

    data = {}
    for idx, name in enumerate(sheets, start=1):
        sheet_xml = ET.fromstring(z.read(f'xl/worksheets/sheet{idx}.xml'))
        rows_data = []
        for r in sheet_xml.findall('.//main:row', ns):
            row_vals = []
            for c in r.findall('.//main:c', ns):
                t = c.attrib.get('t')
                v = c.find('main:v', ns)
                is_elem = c.find('main:is', ns)
                val = ''
                if t == 's' and v is not None and v.text and v.text.isdigit():
                    val = shared_strings[int(v.text)]
                elif t == 'inlineStr' or is_elem is not None:
                    val = ''.join(t_el.text for t_el in is_elem.findall('.//main:t', ns) if t_el.text)
                elif v is not None and v.text:
                    val = v.text
                row_vals.append(val.strip())
            if any(row_vals):
                rows_data.append(row_vals)
        data[name] = rows_data
    return data

def generate_markdown(data):
    lines = []
    lines.append("# ZOOM-PRO — Mapa modulů, API, migrací a integračního stavu")
    lines.append("")
    lines.append("> **Zdroj:** `docs/zoom-pro-mapa-modulu.xlsx`")
    lines.append("> **Stav repozitáře:** Větev `main`, všechny migrace 001–038 integrovány.")
    lines.append("")
    lines.append("---")
    lines.append("")

    # 1. Dashboard
    if 'Dashboard' in data:
        lines.append("## 1. Dashboard přehledu")
        lines.append("")
        rows = data['Dashboard']
        for r in rows:
            if not any(r): continue
            line = " | ".join(r)
            if 'ZOOM-PRO' in line:
                lines.append(f"### {r[0]}")
                lines.append("")
            elif 'Dynamický přehled' in line:
                lines.append(f"*{r[0]}*")
                lines.append("")
            elif len(r) >= 2:
                lines.append(f"- **{r[0]}**: {' — '.join(c for c in r[1:] if c)}")
        lines.append("")
        lines.append("---")
        lines.append("")

    # 2. Mapa modulů
    if 'Mapa modulů' in data:
        lines.append("## 2. Kompletní mapa modulů (M01–M21)")
        lines.append("")
        rows = data['Mapa modulů']
        header_idx = -1
        for i, r in enumerate(rows):
            if len(r) > 0 and r[0] == 'ID':
                header_idx = i
                break
        
        if header_idx != -1:
            headers = rows[header_idx]
            lines.append("| " + " | ".join(headers) + " |")
            lines.append("| " + " | ".join(["---"] * len(headers)) + " |")
            for r in rows[header_idx+1:]:
                r_padded = r + [""] * (len(headers) - len(r))
                r_clean = [cell.replace('|', '\\|') for cell in r_padded[:len(headers)]]
                lines.append("| " + " | ".join(r_clean) + " |")
        lines.append("")
        lines.append("---")
        lines.append("")

    # 3. Migrace
    if 'Migrace 023-038' in data:
        lines.append("## 3. Inventář SQL migrací (023–038)")
        lines.append("")
        rows = data['Migrace 023-038']
        header_idx = -1
        for i, r in enumerate(rows):
            if len(r) > 0 and ('Číslo' in r[0] or 'Soubor' in r[0]):
                header_idx = i
                break
        
        if header_idx != -1:
            headers = rows[header_idx]
            lines.append("| " + " | ".join(headers) + " |")
            lines.append("| " + " | ".join(["---"] * len(headers)) + " |")
            for r in rows[header_idx+1:]:
                r_padded = r + [""] * (len(headers) - len(r))
                r_clean = [cell.replace('|', '\\|') for cell in r_padded[:len(headers)]]
                lines.append("| " + " | ".join(r_clean) + " |")
        lines.append("")
        lines.append("---")
        lines.append("")

    # 4. Merge & Sync Checklist
    if 'Merge & Sync Checklist' in data:
        lines.append("## 4. Integrační a synchronizační checklist")
        lines.append("")
        rows = data['Merge & Sync Checklist']
        header_idx = -1
        for i, r in enumerate(rows):
            if len(r) > 0 and ('Krok' in r[0] or 'Akce' in r[0]):
                header_idx = i
                break
        
        if header_idx != -1:
            headers = rows[header_idx]
            lines.append("| " + " | ".join(headers) + " |")
            lines.append("| " + " | ".join(["---"] * len(headers)) + " |")
            for r in rows[header_idx+1:]:
                r_padded = r + [""] * (len(headers) - len(r))
                r_clean = [cell.replace('|', '\\|') for cell in r_padded[:len(headers)]]
                lines.append("| " + " | ".join(r_clean) + " |")
        lines.append("")

    return chr(10).join(lines)

def main():
    if not os.path.exists(XLSX_PATH):
        print(f"Chyba: Soubor {XLSX_PATH} nenalezen.")
        return
    data = parse_xlsx(XLSX_PATH)
    md_content = generate_markdown(data)
    with open(MD_PATH, 'w', encoding='utf-8') as f:
        f.write(md_content)
    print(f"Úspěšně vygenerováno: {MD_PATH}")

if __name__ == '__main__':
    main()
