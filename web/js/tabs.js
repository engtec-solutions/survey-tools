/** The text of a block for a spreadsheet: tabs between the cells and a line for each row. */
export const toTabs = (rows) => rows.map((row) => row.map((cell) => {
  const text = cell.replace(/[\t\r\n]+/g, " ");
  return text.startsWith('"') ? `"${text.replaceAll('"', '""')}"` : text;
}).join("\t")).join("\n");
