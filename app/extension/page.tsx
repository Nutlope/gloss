import type { Metadata } from "next";
import { ExtensionPage } from "@/components/extension/ExtensionPage";

export const metadata: Metadata = {
  title: "Gloss for Chrome",
  description: "Rewrite the article you're reading in plain words, right on the page, and have any line explained. A free extension for Chrome, Edge, Arc, Brave and Dia.",
  alternates: { canonical: "/extension" },
};

export default function Extension() {
  return <ExtensionPage />;
}
