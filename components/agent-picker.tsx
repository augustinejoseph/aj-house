"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Agent } from "@/lib/model";
export default function AgentPicker({
  initial,
  initialId,
  disabled,
  onBusyChange,
  onAuthError,
}: {
  initial?: Agent | null;
  initialId?: string | null;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onAuthError: (error: unknown) => Promise<void>;
}) {
  const [agents, setAgents] = useState<Agent[]>(initial ? [initial] : []);
  const [selected, setSelected] = useState(initialId || "");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const callbacks = useRef({ onBusyChange, onAuthError });
  callbacks.current = { onBusyChange, onAuthError };
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/agents", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok)
        throw Object.assign(
          new Error(result.error || "Could not load agents"),
          { status: response.status },
        );
      setAgents(result);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not load agents",
      );
      if ((error as { status?: number }).status === 401)
        await callbacks.current.onAuthError(error);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function create() {
    if (!name.trim()) {
      setError("Enter the agent’s name.");
      return;
    }
    setBusy(true);
    callbacks.current.onBusyChange(true);
    setError("");
    try {
      const response = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone }),
      });
      const result = await response.json();
      if (!response.ok)
        throw Object.assign(
          new Error(result.error || "Could not create agent"),
          { status: response.status },
        );
      setAgents((list) =>
        [...list, result].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setSelected(result.id);
      setCreating(false);
      setName("");
      setPhone("");
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not create agent",
      );
      if ((error as { status?: number }).status === 401)
        await callbacks.current.onAuthError(error);
    } finally {
      setBusy(false);
      callbacks.current.onBusyChange(false);
    }
  }
  return (
    <div className="agent-picker full-width">
      <input type="hidden" name="agentId" value={selected} />
      <label>
        Agent (optional)
        <select
          aria-label="Agent"
          value={selected}
          disabled={disabled || busy}
          onChange={(event) => {
            if (event.target.value === "__new__") setCreating(true);
            else setSelected(event.target.value);
          }}
        >
          <option value="">No agent</option>
          {selected && !agents.some((agent) => agent.id === selected) && (
            <option value={selected}>Current agent</option>
          )}
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
              {agent.phone ? ` · ${agent.phone}` : ""}
            </option>
          ))}
          <option value="__new__">＋ Create new agent…</option>
        </select>
      </label>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => setCreating(true)}
      >
        ＋ Create agent
      </button>
      {loading && <small>Loading agents…</small>}
      {creating && (
        <div
          className="agent-create"
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              event.target instanceof HTMLInputElement
            ) {
              event.preventDefault();
              if (!busy && !disabled) void create();
            }
          }}
        >
          <h3>New agent profile</h3>
          <label>
            Agent name
            <input
              aria-label="Agent name"
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={disabled || busy}
              autoComplete="off"
            />
          </label>
          <label>
            Agent phone number (optional)
            <input
              aria-label="Agent phone number"
              type="tel"
              maxLength={50}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              disabled={disabled || busy}
            />
          </label>
          <div className="actions">
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => void create()}
            >
              {busy ? "Creating…" : "Save agent"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setCreating(false);
                setError("");
              }}
            >
              Cancel agent
            </button>
          </div>
          <small>Saved profiles are reusable across houses.</small>
        </div>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void load()}
          >
            Reload agents
          </button>
        </p>
      )}
    </div>
  );
}
