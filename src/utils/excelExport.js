/**
 * SheetJS (xlsx) wrapper for Excel/CSV export. Plan v5 §8.5.
 * Frontend-only export for reports (attendance, payroll) and bank export.
 *
 *   exportToExcel(rows, [{ header: 'Mã NV', key: 'employee_code' }, ...], 'bang-cong-06-2026')
 */
import * as XLSX from 'xlsx'

export function exportToExcel(rows, columns, filename = 'export', { sheetName = 'Sheet1', format = 'xlsx' } = {}) {
  const data = (rows || []).map(row => {
    const out = {}
    ;(columns || []).forEach(col => {
      out[col.header] = typeof col.format === 'function'
        ? col.format(row[col.key], row)
        : (row[col.key] ?? '')
    })
    return out
  })

  const worksheet = XLSX.utils.json_to_sheet(data, {
    header: (columns || []).map(c => c.header),
  })
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName)

  const ext = format === 'csv' ? 'csv' : 'xlsx'
  const bookType = format === 'csv' ? 'csv' : 'xlsx'
  XLSX.writeFile(workbook, `${filename}.${ext}`, { bookType })
}
