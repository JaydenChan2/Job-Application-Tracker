import Link from "next/link";
import { Application } from "@/lib/api";
import StatusBadge from "./StatusBadge";

export default function ApplicationCard({ application }: { application: Application }) {
  return (
    <Link
      href={`/applications/${application.id}`}
      className="block rounded-lg border border-zinc-200 p-4 transition-colors hover:border-zinc-400"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-zinc-900">{application.company}</h3>
          <p className="text-sm text-zinc-600">{application.role}</p>
        </div>
        <StatusBadge status={application.status} />
      </div>
      {application.deadline && (
        <p className="mt-3 text-xs text-zinc-500">
          Deadline:{" "}
          {new Date(application.deadline).toLocaleDateString(undefined, { timeZone: "UTC" })}
        </p>
      )}
    </Link>
  );
}
