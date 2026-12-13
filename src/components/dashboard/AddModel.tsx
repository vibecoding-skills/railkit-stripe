"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button, Input, Label } from "@/components/ui/primitives";

const ID_RE = /^[a-z0-9][a-z0-9._:/-]{0,79}$/i;

/**
 * Add any model that isn't in the built-in list (DeepSeek, Qwen, a fine-tune…)
 * with what it costs you. Use the exact model id your app reports when metering.
 */
export function AddModel({
  existing,
  custom,
  onAdd,
  onRemove,
}: {
  existing: string[];
  custom: string[];
  onAdd: (id: string, inputPer1MUsd: number, outputPer1MUsd: number) => void;
  onRemove: (id: string) => void;
}) {
  const [id, setId] = useState("");
  const [inp, setInp] = useState("");
  const [out, setOut] = useState("");
  const [err, setErr] = useState<string | null>(null);

  function add() {
    const clean = id.trim();
    const i = Number(inp);
    const o = Number(out);
    if (!ID_RE.test(clean)) return setErr("Use the model id your app sends, e.g. deepseek-v4.1-flash.");
    if (existing.includes(clean)) return setErr("That model is already in your list.");
    if (!(inp !== "" && out !== "" && i >= 0 && o >= 0 && i < 10000 && o < 10000)) return setErr("Enter both costs in USD per 1M tokens.");
    onAdd(clean, i, o);
    setId("");
    setInp("");
    setOut("");
    setErr(null);
  }

  return (
    <div className="mt-4 rounded-lg border border-dashed border-zinc-300 p-4">
      <div className="text-[13px] font-medium text-zinc-900">Add another model</div>
      <p className="text-xs text-zinc-500">
        Any model you call, even if it isn&apos;t listed: DeepSeek, Qwen, Mistral, Llama, a fine-tune. Use the exact id your
        app sends when it meters usage.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
        <div>
          <Label htmlFor="add-model-id">Model id</Label>
          <Input id="add-model-id" placeholder="deepseek-v4.1-flash" value={id} onChange={(e) => setId(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="add-model-in">Input $/1M</Label>
          <Input id="add-model-in" type="number" min={0} step="any" value={inp} onChange={(e) => setInp(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="add-model-out">Output $/1M</Label>
          <Input id="add-model-out" type="number" min={0} step="any" value={out} onChange={(e) => setOut(e.target.value)} />
        </div>
        <Button type="button" variant="secondary" onClick={add}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Add
        </Button>
      </div>
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
      {custom.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {custom.map((m) => (
            <span key={m} className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 font-mono text-xs text-zinc-800">
              {m}
              <button type="button" aria-label={`Remove ${m}`} onClick={() => onRemove(m)} className="text-zinc-500 hover:text-zinc-900">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
