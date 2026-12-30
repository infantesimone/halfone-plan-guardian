import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalStringify, hashCanonical, sha256Hex } from "../../src/storage/canonical-json.js";

describe("canonical JSON", () => {
  it("sorts keys recursively and omits whitespace", () => {
    expect(canonicalStringify({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: "x" } })).toBe(
      '{"a":{"c":"x","d":[2,{"y":2,"z":1}]},"b":1}',
    );
  });

  it("omits undefined properties", () => {
    expect(canonicalStringify({ a: 1, b: undefined })).toBe('{"a":1}');
  });

  it("produces the same hash regardless of key order", () => {
    expect(hashCanonical({ a: 1, b: [1, 2] })).toBe(hashCanonical({ b: [1, 2], a: 1 }));
    expect(hashCanonical({ a: [1, 2] })).not.toBe(hashCanonical({ a: [2, 1] }));
  });

  it("hashes raw bytes with sha256", () => {
    const bytes = new Uint8Array([0xff, 0x00, 0x41]);
    expect(sha256Hex(bytes)).toBe(createHash("sha256").update(bytes).digest("hex"));
  });
});
