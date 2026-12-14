import Link from "next/link";
import { Navbar } from "@/components/Navbar";

export default function NotFound() {
  return (
    <>
      <Navbar />
      <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-6xl font-semibold text-indigo-300">404</p>
        <h1 className="text-xl font-semibold text-white">This page doesn&apos;t exist</h1>
        <Link href="/" className="btn-primary">Go home</Link>
      </main>
    </>
  );
}
