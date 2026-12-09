import { describe, expect, it } from "vitest";
import { parseCsv, slugSku } from "@/lib/importers";

describe("CSV import", () => {
  it("reads products, lists and Excel BOM", () => {
    const csv =
      "﻿SKU,Name,Category,Type,Price,Compare At Price,Stock,Sizes,Colors,Material,Description,Details,Image URL\n" +
      'ts-1,Cotton Tee,Men,T-Shirts,22,30,80,"S, M, L",Black|White,Cotton,"Soft tee","Regular fit|Crew neck",https://x.test/a.jpg\n' +
      ",Silk Scarf,,,15,,,,,,,,\n";
    const { products, errors } = parseCsv(csv);
    expect(errors).toEqual([]);
    expect(products[0]).toMatchObject({
      sku: "ts-1",
      name: "Cotton Tee",
      price: 22,
      compareAtPrice: 30,
      stock: 80,
      sizes: ["S", "M", "L"],
      colors: ["Black", "White"],
      details: ["Regular fit", "Crew neck"],
      imageUrl: "https://x.test/a.jpg",
      source: "csv",
    });
    expect(products[1]).toMatchObject({ sku: "P-SILK-SCARF", category: "General", stock: 0, compareAtPrice: null });
  });

  it("reports bad rows with their line number", () => {
    const { products, errors } = parseCsv("name,price\nGood,10\n,5\nBad price,abc\n");
    expect(products).toHaveLength(1);
    expect(errors).toEqual(["Row 3: name is missing", 'Row 4: price "abc" is not a number']);
  });

  it("makes readable SKUs", () => {
    expect(slugSku("Satin Wrap Dress!")).toBe("P-SATIN-WRAP-DRESS");
  });
});
