/* eslint-disable @stylistic/list-style */
import {CUSTOM_INSPECT, type InspectOptions} from '../src/inspect.ts';
import {DataViewReader, type Temp} from '../src/reader.ts';
import {ExtraBytesError, TruncationError} from '../src/errors.ts';
import {assert, describe, test} from 'vitest';
import {withNo16} from './utils.ts';

describe('reader', () => {
  test('DataViewReader', () => {
    const buf = new Uint8Array([
      0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
    ]);
    assert.throws(() => new DataViewReader(buf, {offset: -1}), RangeError);
    assert.throws(() => new DataViewReader(buf, {offset: 100}), RangeError);
    assert.throws(() => new DataViewReader(buf, {offset: 2.1}), RangeError);

    const d = new DataViewReader(buf);
    assert(d);
    assert.equal(d.finished, false);
    assert.equal(d.littleEndian, false);
    d.littleEndian = true;
    assert.equal(d.littleEndian, true);
    d.littleEndian = false;
    assert.equal(d.u8(), 0x61);
    assert.equal(d.u16(), 0x6263);
    assert.equal(d.offset, 3);
    assert.equal(d.original, buf);
    assert.throws(() => d.complete(), ExtraBytesError);
    d.seek(0);
    assert.throws(() => d.seek(-1), RangeError);
    assert.throws(() => d.seek(100), RangeError);
    d.seek(0);
    assert.equal(d.u32(), 0x61626364);
    d.reset();
    assert.equal(d.u64(), 0x6162636465666768n);
    d.reset();
    assert.equal(d.i8(), 0x61);
    d.reset();
    assert.equal(d.i16(), 0x6162);
    d.reset();
    assert.equal(d.i32(), 0x61626364);
    d.reset();
    assert.equal(d.i64(), 0x6162636465666768n);
    d.seek();
    assert.deepEqual(d.bytes(2), new Uint8Array([0x61, 0x62]));
    d.seek();
    assert.deepEqual(d.ascii(2), 'ab');
    assert.throws(() => d.ascii(30), TruncationError);
    d.reset();
    assert.equal(d.f16(), 689);
    d.reset();
    assert.equal(d.f32(), 26100787562286154e+4);
    d.reset();
    assert.equal(d.f64(), 1.2926117907728089e+161);
    d.reset();
    assert.equal(d.utf8(4), 'abcd');

    const d2 = new DataViewReader(new Uint8Array([0, 1]));
    assert.equal(d2.f16(), 5.960464477539063e-8);

    const d3 = new DataViewReader(new Uint8Array([0x7e, 0x00]));
    assert.isNaN(d3.f16());

    const d4 = new DataViewReader(new Uint8Array([0xfc, 0x00]));
    assert.equal(d4.f16(), -Infinity);
    withNo16(() => {
      d2.reset();
      assert.equal(d2.f16(), 5.960464477539063e-8);
      d3.reset();
      assert.isNaN(d3.f16());
      d4.reset();
      assert.equal(d4.f16(), -Infinity);
    });
    d.reset();
    d.skip(1);
    assert.equal(d.u8(), 0x62);
  });

  test('littleEndian', () => {
    const buf = new Uint8Array([0x61, 0x62, 0x63, 0x64]);
    const d = new DataViewReader(buf, {
      littleEndian: true,
      offset: 0,
      ignoreUTF8errors: true,
    });
    assert.equal(d.f16(), 816.5);
    const d2 = new DataViewReader(new Uint8Array([1, 0]), {littleEndian: true});
    assert.equal(d2.f16(), 5.960464477539063e-8);

    withNo16(() => {
      d.reset();
      assert.equal(d.f16(), 816.5);
      d2.reset();
      assert.equal(d2.f16(), 5.960464477539063e-8);
    });
  });

  test('custom inspector', () => {
    const buf = new Uint8Array([0x61, 0x62, 0x63, 0x64]);
    const d = new DataViewReader(buf);

    // Go through some gyrations so we don't have to include node:util.
    const opts: InspectOptions = {
      depth: 2,
      stylize(a: string): string {
        return a;
      },
    };
    function inspect(a: any): string {
      return String(a);
    }

    assert.equal(d[CUSTOM_INSPECT](0, opts, inspect), 'DataViewReader { length: 4, offset: 0, unused: 0x61626364}');
    assert.equal(d[CUSTOM_INSPECT](-1, opts, inspect), '[DataViewReader]');
  });

  test('times', () => {
    const buf = new Uint8Array([0x61, 0x62, 0x63, 0x64]);
    const d = new DataViewReader(buf);
    assert.deepEqual(d.times(2, () => d.u16()), [0x6162, 0x6364]);
  });

  test('truncation', () => {
    const buf = new Uint8Array([
      0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
    ]);
    const r = new DataViewReader(buf, {allowTruncation: true});
    assert.deepEqual(r.bytes(9), new Uint8Array(0));
    assert.deepEqual(r.u8(), NaN);
    assert.deepEqual(r.u16(), NaN);
    assert.deepEqual(r.u32(), NaN);
    assert.deepEqual(r.u64(), -1n);
    assert.deepEqual(r.i8(), NaN);
    assert.deepEqual(r.i16(), NaN);
    assert.deepEqual(r.i32(), NaN);
    assert.deepEqual(r.i64(), DataViewReader.BAD_I64);
    assert.deepEqual(r.f16(), NaN);
    assert.deepEqual(r.f32(), NaN);
    assert.deepEqual(r.f64(), NaN);
    assert.deepEqual(r.times(4, () => r.u8()), []);
    assert.doesNotThrow(() => r.complete());

    assert.equal(r.allowTruncation, true);
    assert.throws(() => r.seek(0), /Invalid seek/);
    assert.throws(() => {
      r.truncated = false;
    });
    assert.doesNotThrow(() => {
      r.truncated = true;
    });
    assert.throws(() => {
      r.allowTruncation = false;
    });
    assert.doesNotThrow(() => {
      r.allowTruncation = true;
    });
  });

  test('invalid size', () => {
    const r = new DataViewReader(new Uint8Array(0));
    assert.throws(() => r.skip(NaN));
    assert.throws(() => r.skip(Infinity));
    assert.throws(() => r.skip(-1));
  });

  test('struct', () => {
    const buf = new Uint8Array([
      0x02, 0x61, 0x62, 0x03, 0x64, 0x65, 0x66, 0x67, 0x68,
    ]);
    const r = new DataViewReader(buf);

    const x = {
      _one: {read: 'u8'},
      ascii: {read: 'ascii', length: (t: Temp) => t.one as number},
    } as const;

    assert.deepEqual(r.struct(x), {
      ascii: 'ab',
    });
    assert.deepEqual(r.struct(x), {
      ascii: 'def',
    });
  });
});
