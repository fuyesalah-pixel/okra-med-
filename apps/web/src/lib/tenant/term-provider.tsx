"use client";
import { createContext, useContext, useEffect, useState } from "react";

const TermContext = createContext<Record<string, string>>({});

export function TermProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  const [terms, setTerms] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch(`/api/tenant/${slug}/settings`)
      .then((r) => r.json())
      .then((d) => setTerms(d.terminology ?? {}))
      .catch(() => {});
  }, [slug]);
  return <TermContext.Provider value={terms}>{children}</TermContext.Provider>;
}

export function useTerm(key: string) {
  const terms = useContext(TermContext);
  return terms[key] ?? key;
}
