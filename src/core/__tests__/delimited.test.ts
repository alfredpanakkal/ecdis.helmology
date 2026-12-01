import { describe, expect, it } from 'vitest';
import { parseDelimitedRows } from '../delimited';

describe('parseDelimitedRows', () => {
  it('parses quoted delimiters and escaped quotes', () => {
    expect(parseDelimitedRows('Name,Latitude\r\n"WP, ""East""",12.5\r\n')).toEqual([
      ['Name', 'Latitude'],
      ['WP, "East"', '12.5'],
    ]);
  });

  it('preserves embedded newlines and normalizes CRLF and bare CR', () => {
    expect(parseDelimitedRows('Name,Note\r\nWP1,"first\r\nsecond\rthird"\r\n')).toEqual([
      ['Name', 'Note'],
      ['WP1', 'first\nsecond\nthird'],
    ]);
  });

  it('supports tabs, BOMs, empty trailing cells, and final records without newline', () => {
    expect(parseDelimitedRows('\uFEFFName\tLatitude\nWP1\t12.5\t', '\t')).toEqual([
      ['Name', 'Latitude'],
      ['WP1', '12.5', ''],
    ]);
  });

  it('ignores physically empty records but preserves delimiter-only records', () => {
    expect(parseDelimitedRows('Name,Latitude\n\nWP1,12.5\n,,\n')).toEqual([
      ['Name', 'Latitude'],
      ['WP1', '12.5'],
      ['', '', ''],
    ]);
  });

  it('rejects malformed quoting', () => {
    expect(() => parseDelimitedRows('Name,Note\nWP1,"not closed')).toThrow(/unterminated quoted field/);
    expect(() => parseDelimitedRows('Name,Note\nWP1,WP"1')).toThrow(/quote found inside an unquoted field/);
    expect(() => parseDelimitedRows('Name,Note\nWP1,"quoted"x')).toThrow(/unexpected character after a quoted field/);
  });

  it('does not treat a quote after leading unquoted whitespace as an opening quote', () => {
    expect(() => parseDelimitedRows('Name,Note\nWP1, "quoted"')).toThrow(/quote found inside an unquoted field/);
  });
});
