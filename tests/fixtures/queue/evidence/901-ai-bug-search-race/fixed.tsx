import { useEffect, useState } from "react";

export default function Search({ search }: { search: (q: string) => Promise<string[]> }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<string[]>([]);

  useEffect(() => {
    if (!query) return;
    let stale = false;
    search(query).then((r) => !stale && setResults(r));
    return () => { stale = true; };
  }, [query]);

  return (
    <div>
      <input aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul>
        {results.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </div>
  );
}
