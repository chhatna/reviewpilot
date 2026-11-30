import { useState } from "react";
import { triggerReview } from "../api.js";

export function ReviewForm({ onDone }: { onDone: () => void }) {
  const [repo, setRepo] = useState("");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const result = await triggerReview({ repo, number: Number(number), dryRun: true });
      setMsg({ text: `Reviewed: ${result.findings.length} finding(s).`, error: false });
      onDone();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="review-form" onSubmit={submit}>
      <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name" required />
      <input
        value={number}
        onChange={(e) => setNumber(e.target.value)}
        placeholder="PR #"
        type="number"
        min={1}
        required
        style={{ width: 90 }}
      />
      <button type="submit" disabled={busy}>
        {busy ? "Reviewing…" : "Review (dry-run)"}
      </button>
      {msg && <span className={`msg${msg.error ? " error" : ""}`}>{msg.text}</span>}
    </form>
  );
}
