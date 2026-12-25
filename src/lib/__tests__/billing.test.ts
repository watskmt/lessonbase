import { describe, expect, it } from "vitest";
import { buildMonthlyInvoices, type BillingStudent } from "../billing";
import { addDays, ageOn, dayOfWeek, shortDate } from "../dates";

const cls = (name: string, monthly_fee: number, extra = {}) => ({ left_at: null, custom_fee: null, classes: { name, monthly_fee }, ...extra });
const student = (id: string, class_enrollments: BillingStudent["class_enrollments"], extra = {}): BillingStudent =>
  ({ id, status: "active", guardians: [{ id: `g-${id}` }], class_enrollments, ...extra });

describe("buildMonthlyInvoices", () => {
  it("複数クラスは1件に合計し、個別月謝と退会済みクラスを反映する", () => {
    const { invoices } = buildMonthlyInvoices(
      [student("a", [cls("初級", 8000), cls("中級", 10000, { custom_fee: 9000 }), cls("旧", 5000, { left_at: "2026-01-01" })])],
      new Set(), 2026, 3, 5);
    expect(invoices).toEqual([{ student_id: "a", guardian_id: "g-a", amount: 17000, due_date: "2026-03-05", description: "初級、中級 月謝", type: "monthly", status: "pending" }]);
  });
  it("請求済み、休会、保護者なし、クラスなしは作らない", () => {
    const { invoices, skipped } = buildMonthlyInvoices([
      student("billed", [cls("初級", 8000)]),
      student("suspended", [cls("初級", 8000)], { status: "suspended" }),
      student("no-guardian", [cls("初級", 8000)], { guardians: [] }),
      student("no-class", []),
    ], new Set(["billed"]), 2026, 3, 1);
    expect(invoices).toEqual([]);
    expect(skipped).toBe(3);
  });
});

describe("dates", () => {
  it("月やうるう日をまたいで計算する", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(dayOfWeek("2026-03-17")).toBe(2);
    expect(shortDate("2026-03-17")).toBe("3/17（火）");
  });
  it("誕生日の前日までは年齢が上がらない", () => {
    expect(ageOn("2016-04-02", "2026-04-01")).toBe(9);
    expect(ageOn("2016-04-02", "2026-04-02")).toBe(10);
  });
});
