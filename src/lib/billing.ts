export interface BillingStudent {
  id: string;
  status: string;
  guardians: { id: string }[];
  class_enrollments: { left_at: string | null; custom_fee: number | null; classes: { name: string; monthly_fee: number } | null }[];
}

/**
 * 月謝の請求を組み立てる。生徒ごとに1件で、受講中のクラスの月謝を合計する。
 * 請求済み、休会・退会、保護者なし、受講クラスなしの生徒は skipped に数える。
 */
export function buildMonthlyInvoices(students: BillingStudent[], alreadyBilled: Set<string>, year: number, month: number, billingDay: number) {
  const active = students.filter((s) => s.status === "active");
  const due_date = `${year}-${String(month).padStart(2, "0")}-${String(billingDay).padStart(2, "0")}`;
  const invoices = active.flatMap((s) => {
    const classes = s.class_enrollments.filter((e) => !e.left_at && e.classes);
    const amount = classes.reduce((sum, e) => sum + (e.custom_fee ?? e.classes!.monthly_fee), 0);
    const guardian = s.guardians[0];
    if (alreadyBilled.has(s.id) || !guardian || amount <= 0) return [];
    return [{
      student_id: s.id, guardian_id: guardian.id, amount, due_date,
      description: `${classes.map((e) => e.classes!.name).join("、")} 月謝`,
      type: "monthly", status: "pending",
    }];
  });
  return { invoices, skipped: active.length - invoices.length };
}
