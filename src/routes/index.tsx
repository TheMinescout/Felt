import { createFileRoute } from "@tanstack/react-router";
import { FeltApp } from "@/components/felt/app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <FeltApp />;
}
