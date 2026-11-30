import { describe, expect, it } from 'vitest';
import { parseDelimitedRows } from '../delimited';

describe('parseDelimitedRows', () => {
  it('parses quoted delimiters and escaped quotes', () => {
    expect(parseDelimitedRows('Name,Latitude\\r\\n"WP, \"\"East\"\"",12.5\\r\\n')).toEqual([
      ['Name', 'Latitude'],
      ['WP, "East"', '12.5'],
    ]);
  });

  it('preserves newlines inside quoted fields and normalizes CRLF', () => {
    expect(parseDelimitedRows('Name,Note\\r\\nWP1,"first line\\r\\nsecond line"\\r\\n')).toEqual([
      ['Name', 'Note'],
      ['WP1', 'first line\\nsecond line'],
    ]);
  });

  it('supports tab-delimited records and a UTF-8 BOM', () => {
    expect(parseDelimitedRows('\\uFEFFName\\tLatitude\\nWP1\\t12.5\\n', '\\t')).toEqual([
      ['Name', 'Latitude'],
      ['WP1', '12.5'],
    ]);
  });

  it('ignores empty records', () => {
    expect(parseDelimitedRows('Name,Latitude\\n\\nWP1,12.5\\n\\n')).toEqual([
      ['Name', 'Latitude'],
      ['WP1', '12.5'],
    ]);
  });

  it('rejects unterminated or malformed quoted fields', () => {
    expect(() => parseDelimitedRows('Name,Note\\nWP1,"not closed')).toThrow(/unterminated quoted field/);
    expect(() => parseDelimitedRows('Name,Note\\nWP1,WP"1')).toThrow(/quote found inside an unquoted field/);
    expect(() => parseDelimitedRows('Name,Note\\nWP1,"quoted"x')).toThrow(/unexpected character after a quoted field/);
  });
});
