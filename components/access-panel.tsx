"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { OWNER_EMAIL } from "@/lib/roles";
type Member = { email: string; role: "viewer" | "editor" };
export default function AccessPanel({
  online,
  onError,
}: {
  online: boolean;
  onError: (error: unknown) => Promise<void>;
}) {
  const errorHandler = useRef(onError);
  errorHandler.current = onError;
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"viewer" | "editor">("viewer");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const request = useCallback(
    async (method = "GET", body?: Member | { email: string }) => {
      const response = await fetch("/api/members", {
        method,
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const result = await response.json();
      if (!response.ok)
        throw Object.assign(
          new Error(result.error || "Could not update access"),
          { status: response.status },
        );
      return result;
    },
    [],
  );
  const load = useCallback(async () => {
    try {
      if (online) setMembers((await request()).members);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not load access",
      );
      await errorHandler.current(error);
    }
  }, [online, request]);
  useEffect(() => {
    void load();
  }, [load]);
  async function update(
    body: Member | { email: string },
    method: "PUT" | "DELETE",
  ) {
    setBusy(true);
    setNotice("");
    try {
      await request(method, body);
      setMembers((await request()).members);
      if (method === "PUT") setEmail("");
      setNotice(
        method === "DELETE"
          ? "Access removed."
          : "Access saved. They can now sign in with Google.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not update access",
      );
      await errorHandler.current(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="detail-section access-panel">
      <h2>Family access</h2>
      <p>
        You decide who can see or change the notebook. Viewers can browse;
        editors can also change houses and photos.
      </p>
      <div className="member-row">
        <div>
          <strong>{OWNER_EMAIL}</strong>
          <small>Permanent owner · manages access</small>
        </div>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void update({ email, role }, "PUT");
        }}
        className="access-form"
      >
        <label>
          Google account email
          <input
            aria-label="Google account email"
            type="email"
            required
            maxLength={320}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="family@gmail.com"
          />
        </label>
        <label>
          Access level
          <select
            aria-label="Access level"
            value={role}
            onChange={(event) =>
              setRole(event.target.value as "viewer" | "editor")
            }
          >
            <option value="viewer">Viewer · read only</option>
            <option value="editor">Editor · can make changes</option>
          </select>
        </label>
        <button className="primary" disabled={!online || busy}>
          Grant access
        </button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {members.map((member) => (
        <div className="member-row" key={member.email}>
          <div>
            <strong>{member.email}</strong>
            <small>
              {member.role === "editor" ? "Can view and edit" : "Can view only"}
            </small>
          </div>
          <select
            aria-label={`Access for ${member.email}`}
            value={member.role}
            disabled={!online || busy}
            onChange={(event) =>
              void update(
                {
                  email: member.email,
                  role: event.target.value as "viewer" | "editor",
                },
                "PUT",
              )
            }
          >
            <option value="viewer">Viewer</option>
            <option value="editor">Editor</option>
          </select>
          <button
            disabled={!online || busy}
            onClick={() => {
              if (confirm(`Remove access for ${member.email}?`))
                void update({ email: member.email }, "DELETE");
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <small>
        Changes apply to the next online request. An offline phone copy cannot
        be remotely erased.
      </small>
    </section>
  );
}
