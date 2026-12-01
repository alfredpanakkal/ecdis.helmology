// Small RFC 4180-style parser for comma- and tab-delimited route files.
// Input size is bounded by the conversion worker's 5 MB file limit.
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
    // Ignore physically empty records, but preserve records containing
    // delimiters (for example ",,") because their column positions matter.
    if (row.length > 1 || row.some((cell) => cell.trim().length > 0)) rows.push(row);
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
      } else if (char === '\r' || char === '\n') {
        if (char === '\r' && input[i + 1] === '\n') i++;
        field += '\n';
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
        // Tolerate insignificant whitespace between a closing quote and
        // the record delimiter; parsers trim header/data cells afterward.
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

  if (inQuotes) throw new Error('Invalid delimited file: unterminated quoted field.');
  if (field.length > 0 || row.length > 0 || afterQuote) finishRow();
  return rows;
}
