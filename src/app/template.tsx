import type { ReactNode } from "react";

export default function Template({ children }: { children: ReactNode }) {
  return <div className="flex flex-col flex-1 w-full">{children}</div>;
}
