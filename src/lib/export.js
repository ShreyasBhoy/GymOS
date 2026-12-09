// Download tables as CSV or Excel. `columns` = [{ header, value: (row) => string|number|Date|null, width? }]

function csvCell(v) {
  if (v === null || v === undefined) return ''
  let s = v instanceof Date ? v.toISOString() : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s            // stop spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function save(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function downloadCsv(rows, columns, filename) {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')]
  for (const r of rows) lines.push(columns.map((c) => csvCell(c.value(r))).join(','))
  save(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), filename.replace(/\.\w+$/, '') + '.csv')
}

export async function downloadXlsx(rows, columns, filename, sheetName = 'Sheet1') {
  const { default: writeXlsxFile } = await import('write-excel-file')
  const header = columns.map((c) => ({ value: c.header, fontWeight: 'bold', backgroundColor: '#e8f5e9' }))
  const body = rows.map((r) => columns.map((c) => {
    const v = c.value(r)
    if (v === null || v === undefined || v === '') return null
    if (typeof v === 'number') return { value: v, type: Number }
    if (v instanceof Date) return { value: v, type: Date, format: 'dd mmm yyyy' }
    return { value: String(v), type: String }
  }))
  await writeXlsxFile([header, ...body], { columns: columns.map((c) => ({ width: c.width || 18 })), sheet: sheetName, fileName: filename.replace(/\.\w+$/, '') + '.xlsx' })
}

export const toRupees = (paise) => (paise === null || paise === undefined ? null : Number(paise) / 100)
