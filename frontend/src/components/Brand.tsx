import Link from "next/link";
import { Code2 } from "lucide-react";

export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold text-white">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-500">
        <Code2 className="h-4 w-4" />
      </span>
      PairUp
    </Link>
  );
}
