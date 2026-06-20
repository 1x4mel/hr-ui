/**
 * SheetJS (xlsx) wrapper for Excel/CSV export. Plan v5 §8.5.
 * Frontend-only export for reports (attendance, payroll) and bank export.
 *
 *   await exportToExcel(rows, [{ header: 'Mã NV', key: 'employee_code' }, ...], 'bang-cong-06-2026')
 *
 * The `xlsx` dependency is dynamically imported on first call so it is split
 * into a lazy chunk and does not bloat the route bundles that merely link the
 * export button.
 */
export async function exportToExcel(rows, columns, filename = 'export', { sheetName = 'Sheet1', format = 'xlsx' } = {}) {
  const XLSX = await import('xlsx')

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
