import { Application } from "./api";
import { toDateInput } from "./dates";

function escapeCell(value: string): string {
  // Prefix cells that spreadsheet apps would treat as formulas.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function downloadApplicationsCsv(applications: Application[]) {
  const header = [
    "Company",
    "Role",
    "Status",
    "Location",
    "Salary",
    "Applied",
    "Deadline",
    "Follow up",
    "Job URL",
  ];
  const rows = applications.map((a) => [
    a.company,
    a.role,
    a.status,
    a.location ?? "",
    a.salary ?? "",
    toDateInput(a.appliedAt),
    toDateInput(a.deadline),
    toDateInput(a.followUpAt),
    a.jobUrl ?? "",
  ]);
  const csv = [header, ...rows].map((row) => row.map(escapeCell).join(",")).join("\r\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `job-applications-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
