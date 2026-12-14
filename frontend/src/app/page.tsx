import Link from "next/link";
import { Code2, MessageSquare, ShieldCheck, Video } from "lucide-react";
import { Navbar } from "@/components/Navbar";

const features = [
  { icon: Video, title: "Face-to-face video", text: "A direct 1-on-1 WebRTC call with mic and camera controls." },
  { icon: Code2, title: "Shared code editor", text: "Both of you type in the same Monaco editor and see each other's changes instantly." },
  { icon: MessageSquare, title: "Session chat", text: "Send links and snippets in a chat that's saved with the session." },
  { icon: ShieldCheck, title: "Private sessions", text: "Each session has one mentor and one student. Nobody else can join." },
];

const steps = [
  { title: "Mentor creates a session", text: "Pick a title and a starting language, then copy the invite link." },
  { title: "Student joins with the link", text: "They sign up as a student and take the single seat in your session." },
  { title: "Start and work together", text: "Video, chat and the shared editor unlock. End it when you're done to save a summary." },
];

export default function Home() {
  return (
    <>
      <Navbar />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4">
        <section className="py-20 text-center sm:py-28">
          <p className="mb-4 inline-block rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
            Live 1-on-1 mentorship
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-6xl">
            Talk, chat and code together in one room.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-slate-400">
            A mentor opens a session and shares the link. The student joins, and you get video, chat and a shared code
            editor side by side.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/signup" className="btn-primary px-5 py-2.5">
              Get started
            </Link>
            <Link href="/login" className="btn-ghost px-5 py-2.5">
              Log in
            </Link>
          </div>
        </section>
        <section className="grid gap-4 pb-12 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, text }) => (
            <div key={title} className="card p-5">
              <Icon className="mb-3 h-5 w-5 text-indigo-300" />
              <h3 className="font-medium text-white">{title}</h3>
              <p className="mt-1 text-sm text-slate-400">{text}</p>
            </div>
          ))}
        </section>
        <section className="pb-24">
          <h2 className="mb-6 text-center text-2xl font-semibold text-white">How it works</h2>
          <ol className="grid gap-4 sm:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step.title} className="card p-5">
                <span className="mb-3 grid h-8 w-8 place-items-center rounded-full bg-indigo-500/20 text-sm font-semibold text-indigo-200">
                  {i + 1}
                </span>
                <h3 className="font-medium text-white">{step.title}</h3>
                <p className="mt-1 text-sm text-slate-400">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-500">
        PairUp · Next.js, Socket.io, WebRTC and Supabase
      </footer>
    </>
  );
}
