// Small RFC 4180-style parser for comma- and tab-delimited route files.
// Supports quoted delimiters, escaped quotes and newlines inside quoted fields.
export function parseDelimitedRows(text: string, delimiter: ',' | '\t' = ','): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let afterQuote = false;

  const finishField = () => {
    row.push(field);
    field = '';
    afterQuote = false;
  };
  const finishRow = () => {
    finishField();
    if (row.some((cell) => cell.trim().length > 0)) rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else if (char === '\r' && input[i + 1] === '\n') {
        field += '\n';
        i++;
      } else {
        field += char;
      }
      continue;
    }

    if (afterQuote) {
      if (char === delimiter) {
        finishField();
      } else if (char === '\r' || char === '\n') {
        finishRow();
        if (char === '\r' && input[i + 1] === '\n') i++;
      } else if (char === ' ' || char === '\t') {
        field += char;
      } else {
        throw new Error('Invalid delimited file: unexpected character after a quoted field.');
      }
      continue;
    }

    if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === '"') {
      throw new Error('Invalid delimited file: quote found inside an unquoted field.');
    } else if (char === delimiter) {
      finishField();
    } else if (char === '\r' || char === '\n') {
      finishRow();
      if (char === '\r' && input[i + 1] === '\n') i++;
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    throw new Error('Invalid delimited file: unterminated quoted field.');
  }
  if (field.length > 0 || row.length > 0 || afterQuote) finishRow();
  return rows;
}
