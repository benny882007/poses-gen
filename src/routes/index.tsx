import { createFileRoute } from "@tanstack/react-router";
import { PoseStudio } from "@/pose/PoseStudio";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <main className="h-[100dvh] overflow-hidden">
      <PoseStudio />
    </main>
  );
}
