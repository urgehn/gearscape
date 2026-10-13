import { describe, it, expect, vi } from 'vitest';
import { parseJavaProperties } from '../../../src/main/sync/javaProperties.js';

// String.raw keeps every backslash exactly as it would sit in the file.
const raw = String.raw;
const parse = (...lines) => parseJavaProperties(lines.join('\n'));

// Non-ASCII characters are built from their code points, so this file stays plain ASCII and
// no editor or tool can quietly swap an escape sequence for the character it stands for.
const E_ACUTE = String.fromCodePoint(0xe9);
const SNOWMAN = String.fromCodePoint(0x2603);
const EMOJI = String.fromCodePoint(0x1f600); // outside the 16-bit range: two UTF-16 units
const NBSP = String.fromCodePoint(0xa0);
const BOM = String.fromCodePoint(0xfeff);
// The six characters backslash, u and four hex digits, as they would sit in the file.
const escapeOf = (hex) => '\\u' + hex;

describe('parseJavaProperties', () => {
  it('reads key=value pairs and skips the header comments RuneLite writes', () => {
    const text = '#RuneLite configuration\r\n#Mon Oct 12 21:14:03 CEST 2026\r\nalpha=1\r\nbeta=two words\r\n';
    const props = parseJavaProperties(text);
    expect([...props]).toEqual([['alpha', '1'], ['beta', 'two words']]);
  });

  it('accepts LF, CRLF and lone CR line endings', () => {
    const props = parseJavaProperties('a=1\nb=2\r\nc=3\rd=4');
    expect(Object.fromEntries(props)).toEqual({ a: '1', b: '2', c: '3', d: '4' });
  });

  it('unescapes spaces in keys', () => {
    const props = parse(
      raw`killcount.rsprofile.AbCdEf12.barrows\ chests=85`,
      raw`personalbest.rsprofile.AbCdEf12.theatre\ of\ blood\ 4\ players=1234.2`,
    );
    expect(props.get('killcount.rsprofile.AbCdEf12.barrows chests')).toBe('85');
    expect(props.get('personalbest.rsprofile.AbCdEf12.theatre of blood 4 players')).toBe('1234.2');
  });

  it('unescapes separators and comment markers inside a key', () => {
    const props = parse(raw`test.key\ with\=eq\#hash\!bang\:colon=v`);
    expect([...props.keys()]).toEqual(['test.key with=eq#hash!bang:colon']);
    expect(props.get('test.key with=eq#hash!bang:colon')).toBe('v');
  });

  it('unescapes \\: in values so stored JSON becomes valid JSON again', () => {
    const props = parse(raw`cachedbank.rsprofile.AbCdEf12.contents=[{"q"\:1,"id"\:21295},{"q"\:5,"id"\:995}]`);
    const value = props.get('cachedbank.rsprofile.AbCdEf12.contents');
    expect(value).toBe('[{"q":1,"id":21295},{"q":5,"id":995}]');
    expect(JSON.parse(value)).toEqual([{ q: 1, id: 21295 }, { q: 5, id: 995 }]);
  });

  it('unescapes every escape java.util.Properties.store writes in a value', () => {
    const props = parse(raw`test.special=a\=b\:c\#d\!e\\f\tg\nh\ri\fj`);
    expect(props.get('test.special')).toBe('a=b:c#d!e\\f\tg\nh\ri\fj');
  });

  it('keeps leading spaces that were escaped and trailing spaces as they are', () => {
    const props = parse(raw`test.leadingSpace=\  two leading spaces and trailing  `);
    expect(props.get('test.leadingSpace')).toBe('  two leading spaces and trailing  ');
  });

  it('reads an escaped backslash at the end of a value as one backslash, not a continuation', () => {
    const props = parse(raw`test.trailingBackslash=ends with backslash\\`, 'next=1');
    expect(props.get('test.trailingBackslash')).toBe('ends with backslash\\');
    expect(props.get('next')).toBe('1');
  });

  it('passes raw non-ASCII text through unchanged', () => {
    const props = parse(`raw=${E_ACUTE}${SNOWMAN} ${EMOJI} end`, `nbsp=Some${NBSP}Name`);
    expect(props.get('raw')).toBe(`${E_ACUTE}${SNOWMAN} ${EMOJI} end`);
    expect(props.get('nbsp')).toBe(`Some${NBSP}Name`);
  });

  it('decodes backslash-u escapes in either letter case, surrogate pairs included', () => {
    const props = parse(`escaped=${escapeOf('00e9')}${escapeOf('2603')} ${escapeOf('D83D')}${escapeOf('de00')} end`);
    expect(props.get('escaped')).toBe(`${E_ACUTE}${SNOWMAN} ${EMOJI} end`);
  });

  it('joins continuation lines and drops the leading whitespace of the continued line', () => {
    const props = parse('long=first \\', '    second\\', 'third', 'after=1');
    expect(props.get('long')).toBe('first secondthird');
    expect(props.get('after')).toBe('1');
  });

  it('treats a continued line that starts with # as data, not as a comment', () => {
    const props = parse('a=one\\', '#two', 'b=2');
    expect(props.get('a')).toBe('one#two');
    expect(props.get('b')).toBe('2');
  });

  it('drops a continuation backslash on the last line of the file', () => {
    const props = parseJavaProperties('a=tail\\');
    expect(props.get('a')).toBe('tail');
  });

  it('skips blank lines and # or ! comments, also when they are indented', () => {
    const props = parse('', '   ', '# comment', '! comment', '\t # indented comment', 'a=has # and ! inside', '  b=2');
    expect([...props]).toEqual([['a', 'has # and ! inside'], ['b', '2']]);
  });

  it('accepts =, : and whitespace as the separator and an entry with no value', () => {
    const props = parse('a=1', 'b:2', 'c 3', 'd = 4', 'e :  5', 'f', 'g=', 'h==x');
    expect(Object.fromEntries(props)).toEqual({ a: '1', b: '2', c: '3', d: '4', e: '5', f: '', g: '', h: '=x' });
  });

  it('strips a UTF-8 byte order mark before the first line', () => {
    const props = parseJavaProperties(`${BOM}#RuneLite configuration\nfirst=1\n`);
    expect([...props]).toEqual([['first', '1']]);
  });

  it('lets the last of two equal keys win', () => {
    expect(parse('a=1', 'a=2').get('a')).toBe('2');
  });

  it('returns an empty map for empty text', () => {
    expect(parseJavaProperties('').size).toBe(0);
  });

  it('rejects a malformed \\u escape the way java.util.Properties does', () => {
    expect(() => parse(raw`a=bad \uZZZZ`)).toThrow('Malformed \\uxxxx encoding');
    expect(() => parse(raw`a=short \u12`)).toThrow('Malformed \\uxxxx encoding');
  });
});

describe('parseJavaProperties with a key filter', () => {
  it('asks the filter once per entry with the unescaped key', () => {
    const filter = vi.fn(() => true);
    parseJavaProperties(['# comment', raw`killcount.rsprofile.AbCdEf12.barrows\ chests=85`, 'plain=1'].join('\n'), filter);
    expect(filter.mock.calls).toEqual([['killcount.rsprofile.AbCdEf12.barrows chests'], ['plain']]);
  });

  it('stores only the entries the filter accepts', () => {
    const text = ['keep.one=1', 'drop.one=secret-a', 'keep.two=2', 'drop.two=secret-b', 'drop.three=secret-c'].join('\n');
    const filter = vi.fn((key) => key.startsWith('keep.'));
    const props = parseJavaProperties(text, filter);
    expect(filter).toHaveBeenCalledTimes(5);
    expect(props.size).toBe(2);
    expect([...props]).toEqual([['keep.one', '1'], ['keep.two', '2']]);
    expect(JSON.stringify([...props])).not.toContain('secret');
  });

  it('never unescapes the value of a rejected key', () => {
    // The value below cannot be unescaped: without the filter the parser throws on it.
    const text = ['keep.one=1', raw`drop.bad=broken \uZZZZ escape`, 'keep.two=2'].join('\n');
    expect(() => parseJavaProperties(text)).toThrow('Malformed \\uxxxx encoding');

    const props = parseJavaProperties(text, (key) => key.startsWith('keep.'));
    expect([...props]).toEqual([['keep.one', '1'], ['keep.two', '2']]);
  });

  it('still refuses a malformed escape in a key, because the key is unescaped before the filter is asked', () => {
    const filter = vi.fn(() => false);
    expect(() => parseJavaProperties(raw`bad\uZZZZkey=1`, filter)).toThrow('Malformed \\uxxxx encoding');
    expect(filter).not.toHaveBeenCalled();
  });

  it('skips the continuation lines of a rejected entry as part of that entry', () => {
    const text = ['drop.long=first\\', 'keep.fake=not a real entry', 'keep.real=1'].join('\n');
    const props = parseJavaProperties(text, (key) => key.startsWith('keep.'));
    expect([...props]).toEqual([['keep.real', '1']]);
  });
});
