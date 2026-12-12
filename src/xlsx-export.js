import writeExcelFile from 'write-excel-file/browser';

export async function downloadWorkbook(rows, filename) {
  const cells = rows.map((row, index) => row.map(value => ({
    value: String(value ?? ''),
    type: String,
    ...(index === 0 ? { fontWeight: 'bold' } : {}),
  })));
  await writeExcelFile(cells, { sheet: 'Daftar kejadian', worker: false }).toFile(filename);
}
