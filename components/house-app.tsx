"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { signIn, signOut } from "next-auth/react";
import {
  emptyHouse,
  label,
  money,
  lakhsToRupees,
  rupeesToLakhs,
  orderedPhotos,
  type House,
  type HouseInput,
  type Photo,
} from "@/lib/model";
import {
  cacheEpoch,
  cachedPhoto,
  clearPrivate,
  photoKey,
  readiness,
  savePhoto,
  saveSnapshot,
  snapshot,
} from "@/lib/offline";
import { canEdit, type AccessRole } from "@/lib/roles";
import VideoPreview from "./video-preview";
import AccessPanel from "./access-panel";
import AgentPicker from "./agent-picker";
import InstallApp from "./install-app";
import { compressPhoto } from "@/lib/compress";

type Filter = "all" | "shortlisted" | "rejected" | "archived";
async function api(path: string, options?: RequestInit) {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const body = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(body.error || "Request failed"), {
      status: response.status,
    });
  return body;
}
const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
const isUnauthorized = (error: unknown) =>
  (error as { status?: number })?.status === 401;
const fmtDate = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

export default function HouseApp() {
  const [houses, setHouses] = useState<House[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AccessRole>("viewer");
  const [manageAccess, setManageAccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const signInPending = useRef(false);
  const [online, setOnline] = useState(true);
  const editable = online && canEdit(role);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [compare, setCompare] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [editor, setEditor] = useState<House | "new" | null>(null);
  const [photosFor, setPhotosFor] = useState<string | null>(null);
  const [cacheEnabled, setCacheEnabled] = useState(true);
  const [storage, setStorage] = useState("");
  const [cacheRevision, setCacheRevision] = useState(0);
  const refreshSequence = useRef(0);
  const invalidate = useCallback(async () => {
    refreshSequence.current++;
    setEmail("");
    setRole("viewer");
    setManageAccess(false);
    setHouses([]);
    setEditor(null);
    setPhotosFor(null);
    setDetail(null);
    setCompare(false);
    setSelected([]);
    await clearPrivate();
  }, []);
  const load = useCallback(
    async (initial = false) => {
      const sequence = ++refreshSequence.current;
      try {
        const saved = await snapshot().catch(() => undefined);
        if (!navigator.onLine) {
          if (saved) {
            setHouses(saved.houses);
            setEmail(saved.email);
            setRole(saved.role ?? "viewer");
            setMessage(
              `Offline · showing the copy saved ${fmtDate(saved.savedAt)}. Editing requires internet.`,
            );
          }
          return;
        }
        const me = await api("/api/me");
        if (
          sequence !== refreshSequence.current ||
          localStorage.getItem("aj-house-signout")
        )
          return;
        if (saved && saved.email !== me.email) await clearPrivate();
        setEmail(me.email);
        setRole(me.role ?? "viewer");
        try {
          const records: House[] = await api("/api/houses");
          if (
            sequence !== refreshSequence.current ||
            localStorage.getItem("aj-house-signout")
          )
            return;
          setHouses(records);
          setMessage("");
          try {
            await saveSnapshot({
              email: me.email,
              role: me.role,
              houses: records,
              savedAt: new Date().toISOString(),
            });
            setCacheEnabled(true);
          } catch {
            setMessage(
              "Changes are on the server, but phone storage is full or unavailable. Offline browsing may be incomplete.",
            );
          }
          setCacheRevision((v) => v + 1);
        } catch (error) {
          if (isUnauthorized(error)) throw error;
          if (saved && saved.email === me.email) setHouses(saved.houses);
          setMessage(
            `${errorText(error)} Showing the last saved copy if available.`,
          );
        }
      } catch (error) {
        if (
          sequence !== refreshSequence.current ||
          localStorage.getItem("aj-house-signout")
        )
          return;
        if (isUnauthorized(error)) {
          await invalidate();
          if (!initial) setMessage("Your session ended. Please sign in again.");
        } else setMessage(errorText(error));
      } finally {
        setLoading(false);
      }
    },
    [invalidate],
  );

  useEffect(() => {
    const updateOnline = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) {
        if (localStorage.getItem("aj-house-signout"))
          void signOut({ redirect: false }).then(() => {
            localStorage.removeItem("aj-house-signout");
            void load();
          });
        else void load();
      }
    };
    setOnline(navigator.onLine);
    if (localStorage.getItem("aj-house-signout")) {
      void invalidate().then(() => {
        setLoading(false);
        if (navigator.onLine)
          void signOut({ redirect: false }).then(() => {
            localStorage.removeItem("aj-house-signout");
            window.location.assign("/");
          });
      });
    } else void load(true);
    const channel = new BroadcastChannel("aj-house-access");
    channel.onmessage = (event) => {
      if (event.data === "logout") void invalidate();
    };
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    const visibility = () => {
      if (
        document.visibilityState === "visible" &&
        navigator.onLine &&
        !localStorage.getItem("aj-house-signout")
      )
        void load();
    };
    document.addEventListener("visibilitychange", visibility);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker
        .register("/sw.js")
        .then(async () => {
          const registration = await navigator.serviceWorker.ready;
          const assets = [
            ...document.querySelectorAll<HTMLScriptElement>("script[src]"),
          ]
            .map((s) => s.src)
            .concat(
              performance.getEntriesByType("resource").map((e) => e.name),
            );
          registration.active?.postMessage({
            type: "CACHE_ASSETS",
            urls: assets,
          });
        })
        .catch(() =>
          setMessage(
            "Offline app setup failed. You can still use the app online.",
          ),
        );
    }
    return () => {
      channel.close();
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [load, invalidate]);

  useEffect(() => {
    void navigator.storage
      ?.estimate()
      .then((s) =>
        setStorage(
          `${((s.usage || 0) / 1048576).toFixed(1)} MB used on this device`,
        ),
      );
  }, [cacheRevision]);
  async function logout() {
    localStorage.setItem("aj-house-signout", "1");
    const channel = new BroadcastChannel("aj-house-access");
    channel.postMessage("logout");
    channel.close();
    await invalidate();
    if (navigator.onLine) {
      await signOut({ redirect: false });
      localStorage.removeItem("aj-house-signout");
    } else
      setMessage(
        "Phone copy cleared. Reconnect to finish signing out of Google login.",
      );
  }
  async function authFailure(error: unknown) {
    if (isUnauthorized(error)) await invalidate();
    setMessage(errorText(error));
  }
  async function saved(house: House) {
    if (!houses.some((item) => item.id === house.id)) setPhotosFor(house.id);
    setEditor(null);
    setDetail(house.id);
    setHouses((list) => [house, ...list.filter((h) => h.id !== house.id)]);
    await load();
  }
  async function archive(house: House) {
    if (!online) return;
    try {
      const result = await api(`/api/houses/${house.id}`, {
        method: "PUT",
        body: JSON.stringify({
          version: house.version,
          data: { ...house.data, archived: !house.data.archived },
        }),
      });
      await saved(result);
    } catch (error) {
      await authFailure(error);
    }
  }
  async function toggleShortlist(house: House) {
    if (!editable) return;
    try {
      const result: House = await api(`/api/houses/${house.id}`, {
        method: "PUT",
        body: JSON.stringify({
          version: house.version,
          data: {
            ...house.data,
            status: house.data.status === "shortlisted" ? "visited" : "shortlisted",
          },
        }),
      });
      setHouses((list) => list.map((item) => item.id === result.id ? result : item));
      await load();
    } catch (error) {
      await authFailure(error);
    }
  }
  async function clearCache() {
    setCacheEnabled(false);
    try {
      await clearPrivate();
      setCacheRevision((v) => v + 1);
      setMessage(
        "Phone copy cleared. Refresh online to save details and viewed photos again.",
      );
    } catch {
      setMessage(
        "Could not clear phone storage. Close other tabs and try again.",
      );
    }
  }
  const visible = houses
    .filter((h) =>
      filter === "archived"
        ? h.data.archived
        : !h.data.archived && (filter === "all" || h.data.status === filter),
    )
    .filter((h) =>
      `${label(h)} ${h.data.address} ${h.data.description} ${h.data.notes}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const active = houses.find((h) => h.id === detail);
  function toggleCompare(id: string) {
    if (selected.includes(id)) setSelected(selected.filter((x) => x !== id));
    else if (selected.length < 4) setSelected([...selected, id]);
    else setMessage("Choose up to four houses to compare.");
  }

  if (loading)
    return (
      <main className="welcome">
        <div className="brand-mark">⌂</div>
        <h1>Opening your house notebook…</h1>
      </main>
    );
  if (!email)
    return (
      <main className="welcome">
        <div className="brand-mark">⌂</div>
        <p className="eyebrow">AJ-HOUSE / FAMILY NOTEBOOK</p>
        <h1>
          A place for
          <br />
          your next place.
        </h1>
        <p>
          Keep the houses you visit, the details you notice,
          <br />
          and the decisions you make. Together.
        </p>
        <button
          className="primary"
          disabled={!online || signingIn}
          aria-busy={signingIn}
          onClick={async () => {
            if (signInPending.current) return;
            signInPending.current = true;
            setSigningIn(true);
            setMessage("");
            try {
              localStorage.removeItem("aj-house-signout");
              await signIn("google", { callbackUrl: "/" });
            } catch (error) {
              signInPending.current = false;
              setSigningIn(false);
              setMessage(errorText(error));
            }
          }}
        >
          {signingIn ? (
            <><span className="login-spinner" aria-hidden="true" /> Connecting to Google…</>
          ) : (
            <>Continue with Google <span>↗</span></>
          )}
        </button>
        <small>Private access for approved family members.</small>
        {!online && (
          <p>Reconnect to sign in, or open a previously saved phone copy.</p>
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
      </main>
    );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="aj-house home">
          <span className="brand-mark">⌂</span> aj-house
          <span className="brand-dot">.</span>
        </a>
        <p className="eyebrow">OUR NEXT CHAPTER</p>
        <nav aria-label="House filters">
          {(
            [
              ["all", "All houses", "▦"],
              ["shortlisted", "Shortlist", "♡"],
              ["rejected", "Passed on", "−"],
              ["archived", "Archive", "▤"],
            ] as const
          ).map(([key, title, icon]) => (
            <button
              key={key}
              className={
                filter === key && !detail && !compare ? "nav-active" : ""
              }
              onClick={() => {
                setManageAccess(false);
                setFilter(key);
                setDetail(null);
                setCompare(false);
              }}
            >
              <span>{icon}</span>
              {title}
              <small>
                {
                  houses.filter((h) =>
                    key === "archived"
                      ? h.data.archived
                      : !h.data.archived &&
                        (key === "all" || h.data.status === key),
                  ).length
                }
              </small>
            </button>
          ))}
        </nav>
        {role === "owner" && (
          <button
            className="text-button"
            onClick={() => {
              setManageAccess(true);
              setDetail(null);
              setCompare(false);
            }}
          >
            Manage access
          </button>
        )}
        <div className="sidebar-note">
          <span>⌁</span>
          <p>
            A house becomes a home
            <br />
            one good decision at a time.
          </p>
        </div>
        <div className="account">
          <span className="avatar">{email.slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>Family space</strong>
            <small>{email}</small>
          </div>
        </div>
        <button
          className="text-button logout"
          onClick={() =>
            void logout().catch((error) => setMessage(errorText(error)))
          }
        >
          Sign out ↗
        </button>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span className="breadcrumb">
            Our notebook <span>/</span>{" "}
            {compare ? "Compare" : active ? label(active) : "Houses"}
          </span>
          <span className={`connection ${online ? "" : "offline"}`}>
            <i />
            {online
              ? role === "viewer"
                ? "Viewer · read only"
                : "Connected"
              : "Offline · read only"}
          </span>
        </header>
        <main className="main-content">
          {message && (
            <div role="status" className="notice">
              {message}
              <button
                aria-label="Dismiss message"
                onClick={() => setMessage("")}
              >
                ×
              </button>
            </div>
          )}
          {manageAccess && role === "owner" ? (
            <AccessPanel online={online} onError={authFailure} />
          ) : compare ? (
            <>
              <button className="text-button" onClick={() => setCompare(false)}>
                ← Back to houses
              </button>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">THE DETAILS, SIDE BY SIDE</p>
                  <h1>Find your favourite.</h1>
                </div>
              </div>
              <Comparison
                houses={houses.filter((h) => selected.includes(h.id))}
              />
            </>
          ) : active ? (
            <>
              <button className="text-button" onClick={() => setDetail(null)}>
                ← Back to houses
              </button>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">
                    {active.data.archived
                      ? "ARCHIVED"
                      : active.data.status.toUpperCase()}
                  </p>
                  <h1>{label(active)}</h1>
                  <p>{active.data.address || "Location not added"}</p>
                </div>
                <div className="actions">
                  <button
                    disabled={!editable}
                    onClick={() => setEditor(active)}
                  >
                    Edit details ↗
                  </button>
                  <button
                    disabled={!editable}
                    onClick={() => void archive(active)}
                  >
                    {active.data.archived ? "Restore" : "Archive"}
                  </button>
                </div>
              </div>
              <Detail
                key={active.id}
                house={active}
                startWithPhotos={photosFor === active.id}
                onPhotosClose={() => setPhotosFor(null)}
                editable={editable}
                email={email}
                online={online}
                cacheEnabled={cacheEnabled}
                onError={authFailure}
                onChange={load}
                onCached={() => setCacheRevision((v) => v + 1)}
              />
            </>
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">A LITTLE CLOSER TO HOME</p>
                  <h1>
                    {filter === "all"
                      ? "The house hunt."
                      : filter === "shortlisted"
                        ? "The possibilities."
                        : filter === "archived"
                          ? "Filed for later."
                          : "Passed on."}
                  </h1>
                  <p>Every visit, every detail. All in one place.</p>
                </div>
                <button
                  className="primary"
                  disabled={!editable}
                  onClick={() => setEditor("new")}
                >
                  <span>＋</span> Add a house
                </button>
              </div>
              <div className="stats">
                <div>
                  <span>HOUSES VISITED</span>
                  <strong>
                    {houses
                      .filter((h) => !h.data.archived)
                      .length.toString()
                      .padStart(2, "0")}
                  </strong>
                </div>
                <div>
                  <span>ON THE SHORTLIST</span>
                  <strong>
                    {houses
                      .filter(
                        (h) =>
                          !h.data.archived && h.data.status === "shortlisted",
                      )
                      .length.toString()
                      .padStart(2, "0")}
                    <small>Worth another look ↗</small>
                  </strong>
                </div>
                <div className="stats-note">
                  <span>YOUR FAMILY’S NEXT HOME</span>
                  <p>
                    Take your time.
                    <br />
                    The right place is worth it.
                  </p>
                </div>
              </div>
              <div className="list-toolbar">
                <div>
                  <h2>
                    {filter === "all"
                      ? "Your visits"
                      : filter === "shortlisted"
                        ? "Shortlisted houses"
                        : filter === "archived"
                          ? "Archived houses"
                          : "Rejected houses"}{" "}
                    <span>{visible.length}</span>
                  </h2>
                  <p>Select a few to compare the details.</p>
                </div>
                <label className="search">
                  <span>⌕</span>
                  <input
                    aria-label="Search houses"
                    placeholder="Search houses or locality"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
              </div>
              {visible.length ? (
                <div className="house-grid">
                  {visible.map((h) => (
                    <HouseCard
                      key={h.id}
                      house={h}
                      checked={selected.includes(h.id)}
                      onSelect={() => toggleCompare(h.id)}
                      onOpen={() => setDetail(h.id)}
                      editable={editable}
                      onShortlist={() => toggleShortlist(h)}
                      email={email}
                      online={online}
                      cacheEnabled={cacheEnabled}
                      onError={authFailure}
                      onCached={() => setCacheRevision((v) => v + 1)}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <span>⌂</span>
                  <h2>
                    {search
                      ? "No matching houses"
                      : "Your next home starts with a visit."}
                  </h2>
                  <p>
                    {search
                      ? "Try a different name or locality."
                      : "Add the first house and keep the details fresh."}
                  </p>
                  {!search && filter === "all" && (
                    <button
                      disabled={!editable}
                      className="primary"
                      onClick={() => setEditor("new")}
                    >
                      ＋ Add your first house
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          <InstallApp />
          <footer className="storage-panel">
            <div>
              <strong>On this phone</strong>
              <p>
                {storage || "Browser storage"} · details and viewed photos are
                cached automatically.
              </p>
            </div>
            <div className="actions">
              <button
                className="text-button"
                onClick={() =>
                  void navigator.storage
                    ?.persist()
                    .then((ok) =>
                      setMessage(
                        ok
                          ? "Persistent phone storage enabled."
                          : "Your browser manages storage automatically. Cached copies may be removed.",
                      ),
                    )
                }
              >
                Keep offline copy
              </button>
              <button className="text-button" onClick={() => void clearCache()}>
                Clear phone copy
              </button>
              <button
                className="text-button"
                disabled={!online}
                onClick={() => void load()}
              >
                Refresh ↻
              </button>
            </div>
          </footer>
        </main>
      </div>
      {selected.length > 0 && (
        <div className="compare-bar">
          <span>{selected.length} of 4 houses selected</span>
          <button
            className="text-button"
            onClick={() => {
              setSelected([]);
              setCompare(false);
            }}
          >
            Clear
          </button>
          <button
            className="primary"
            disabled={selected.length < 2}
            onClick={() => {
              setManageAccess(false);
              setCompare(true);
              setDetail(null);
            }}
          >
            Compare houses →
          </button>
        </div>
      )}
      {editor && (
        <HouseEditor
          house={editor === "new" ? null : editor}
          online={editable}
          onClose={() => setEditor(null)}
          onSaved={saved}
          onAuthError={authFailure}
        />
      )}
    </div>
  );
}

type ImageProps = {
  photo: Photo;
  email: string;
  online: boolean;
  cacheEnabled: boolean;
  onCached: () => void;
  onError: (error: unknown) => Promise<void>;
  onOpen?: () => void;
};
function PhotoImage({
  onOpen,
  photo,
  email,
  online,
  cacheEnabled,
  onCached,
  onError,
}: ImageProps) {
  const zoom = useRef<HTMLDialogElement>(null);
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const handlers = useRef({ onCached, onError });
  handlers.current = { onCached, onError };
  useEffect(() => {
    let active = true;
    let url = "";
    const abort = new AbortController();
    const generation = cacheEpoch();
    setSrc("");
    setFailed(false);
    void (async () => {
      let blob = cacheEnabled
        ? await cachedPhoto(photoKey(photo)).catch(() => undefined)
        : undefined;
      if (!blob && online) {
        const signed = await api(`/api/photos/${photo.id}`, {
          signal: abort.signal,
        });
        const response = await fetch(signed.url, {
          signal: abort.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Could not download photo");
        blob = await response.blob();
        if (active && cacheEnabled) {
          try {
            await savePhoto(photoKey(photo), blob, email, generation);
            handlers.current.onCached();
          } catch {
            await handlers.current.onError(
              new Error(
                "Photo opened, but could not be saved offline. Phone storage may be full.",
              ),
            );
          }
        }
      }
      if (!active) return;
      if (!blob) {
        setFailed(true);
        return;
      }
      url = URL.createObjectURL(blob);
      setSrc(url);
    })().catch((error) => {
      if (active) {
        setFailed(true);
        if (isUnauthorized(error)) void handlers.current.onError(error);
      }
    });
    return () => {
      active = false;
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo.id, photo.createdAt, email, online, cacheEnabled, retry]);
  return src ? (
    <>
      <button
        className="image-open"
        aria-label={onOpen ? "View house details" : "View full house photo"}
        onClick={() => onOpen ? onOpen() : zoom.current?.showModal()}
      >
        <img src={src} alt="House visit photo" loading="lazy" />
      </button>
      <dialog className="photo-view" ref={zoom}>
        <button aria-label="Close photo" onClick={() => zoom.current?.close()}>
          ×
        </button>
        <img src={src} alt="Full house visit photo" />
      </dialog>
    </>
  ) : (
    <div className="photo-placeholder">
      <span>⌂</span>
      {failed ? (
        <>
          <small>
            {online ? "Photo unavailable" : "Photo not saved offline"}
          </small>
          {online && (
            <button onClick={() => setRetry((v) => v + 1)}>Retry</button>
          )}
        </>
      ) : (
        <small>Opening photo…</small>
      )}
    </div>
  );
}
function HouseCard({
  house,
  checked,
  onSelect,
  onOpen,
  editable,
  onShortlist,
  ...imageProps
}: {
  house: House;
  checked: boolean;
  onSelect: () => void;
  onOpen: () => void;
  editable: boolean;
  onShortlist: () => Promise<void>;
} & Omit<ImageProps, "photo">) {
  const images = orderedPhotos(house);
  const [slide, setSlide] = useState(0);
  const [shortlisting, setShortlisting] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const index = Math.min(slide, Math.max(0, images.length - 1));
  useEffect(() => {
    setSlide(0);
  }, [house.id, house.data.coverPhotoId]);
  function move(direction: number) {
    if (images.length > 1)
      setSlide((current) => (Math.min(current, images.length - 1) + direction + images.length) % images.length);
  }
  return (
    <article className="house-card" onClick={(event) => {
      if (!(event.target as HTMLElement).closest("button, a, input, label, dialog")) onOpen();
    }}>
      <div
        className="card-photo"
        tabIndex={images.length > 1 ? 0 : undefined}
        role="group"
        aria-label={`Photos of ${label(house)}. Use left and right arrow keys.`}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            event.stopPropagation();
            move(event.key === "ArrowRight" ? 1 : -1);
          }
        }}
        onTouchStart={(event) => {
          start.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
          swiped.current = false;
        }}
        onTouchEnd={(event) => {
          if (start.current && images.length > 1) {
            const delta = event.changedTouches[0].clientX - start.current.x;
            const vertical = event.changedTouches[0].clientY - start.current.y;
            if (Math.abs(delta) > 40 && Math.abs(delta) > Math.abs(vertical)) {
              swiped.current = true;
              move(delta < 0 ? 1 : -1);
            }
          }
          start.current = null;
        }}
        onTouchCancel={() => { start.current = null; swiped.current = false; }}
        onClickCapture={(event) => {
          if (swiped.current) {
            event.preventDefault();
            event.stopPropagation();
            swiped.current = false;
          }
        }}
      >
        {images[index] ? (
          <PhotoImage photo={images[index]} {...imageProps} onOpen={onOpen} />
        ) : (
          <div className="photo-placeholder">
            <span>⌂</span>
            <small>A new possibility</small>
          </div>
        )}
        {images.length > 1 && (
          <div className="carousel-controls">
            <button
              aria-label={`Previous photo of ${label(house)}`}
              onClick={() => move(-1)}
            >
              ‹
            </button>
            <span aria-live="polite">
              {index + 1} / {images.length}
            </span>
            <button
              aria-label={`Next photo of ${label(house)}`}
              onClick={() => move(1)}
            >
              ›
            </button>
          </div>
        )}
        <span className={`badge ${house.data.status}`}>
          {house.data.status === "shortlisted"
            ? "♡ Shortlisted"
            : house.data.status === "rejected"
              ? "Passed on"
              : "Visited"}
        </span>
        <label className="compare-check">
          <input
            type="checkbox"
            checked={checked}
            onChange={onSelect}
            aria-label={`Compare ${label(house)}`}
          />
        </label>
      </div>
      <div className="card-content">
        <button className="card-title" onClick={onOpen}>
          {label(house)} <span>↗</span>
        </button>
        <p className="locality">{house.data.address || "Locality not added"}</p>
        <div className="card-price">
          {money(house.data.price)}
          <small>Asking price</small>
        </div>
        <div className="card-facts">
          <span>
            <strong>{house.data.bedrooms}</strong> bedrooms
          </span>
          <span>
            <strong>{house.data.cents}</strong> cents
          </span>
          <span>
            <strong>{house.data.age}</strong> years old
          </span>
        </div>
        <VideoPreview link={house.data.youtubeLink} />
        <div className="card-bottom">
          <span>
            {house.data.visitDate
              ? `Visited ${new Date(house.data.visitDate + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
              : "Visit date not added"}
          </span>
          <button
            className="shortlist-button"
            disabled={!editable || shortlisting}
            aria-pressed={house.data.status === "shortlisted"}
            onClick={async () => {
              setShortlisting(true);
              try { await onShortlist(); }
              finally { setShortlisting(false); }
            }}
          >
            {house.data.status === "shortlisted" ? "♥ Remove from shortlist" : "♡ Shortlist"}
          </button>
          <button className="text-button" onClick={onOpen}>
            View details →
          </button>
        </div>
      </div>
    </article>
  );
}
function Comparison({ houses }: { houses: House[] }) {
  const rows: [string, (h: House) => React.ReactNode][] = [
    ["Asking price", (h) => money(h.data.price)],
    ["Expected final price", (h) => money(h.data.predictedPrice)],
    ["Land", (h) => `${h.data.cents} cents`],
    [
      "Built-up area",
      (h) => (h.data.builtUp == null ? "—" : `${h.data.builtUp} sq ft`),
    ],
    ["Age", (h) => `${h.data.age} years`],
    ["Bedrooms", (h) => h.data.bedrooms],
    ["Bathrooms", (h) => h.data.bathrooms ?? "—"],
    ["Attached bathrooms", (h) => h.data.attachedBathrooms ?? "—"],
    ["Locality", (h) => h.data.address || "—"],
    ["Description", (h) => h.data.description || "—"],
    ["Visit notes", (h) => h.data.notes || "—"],
  ];
  return (
    <div className="comparison">
      <table>
        <caption className="sr-only">Selected house comparison</caption>
        <thead>
          <tr>
            <th>Property details</th>
            {houses.map((h) => (
              <th key={h.id}>{label(h)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {houses.map((h) => (
                <td key={h.id}>{value(h)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Detail({
  house,
  startWithPhotos,
  onPhotosClose,
  editable,
  email,
  online,
  cacheEnabled,
  onError,
  onChange,
  onCached,
}: {
  house: House;
  startWithPhotos: boolean;
  onPhotosClose: () => void;
  editable: boolean;
  email: string;
  online: boolean;
  cacheEnabled: boolean;
  onError: (error: unknown) => Promise<void>;
  onChange: () => Promise<void>;
  onCached: () => void;
}) {
  const [photosOpen, setPhotosOpen] = useState(startWithPhotos);
  const [photoError, setPhotoError] = useState("");
  const photoDialog = useRef<HTMLDialogElement>(null);
  const primaryId = orderedPhotos(house)[0]?.id;
  useEffect(() => {
    if (photosOpen) photoDialog.current?.showModal();
  }, [photosOpen]);
  function closePhotos() {
    if (!busy) {
      setPhotosOpen(false);
      onPhotosClose();
    }
  }
  const [pending, setPending] = useState<
    { id: string; file: File; error?: string }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const onCachedRef = useRef(onCached);
  onCachedRef.current = onCached;
  useEffect(() => {
    void readiness(house)
      .then((value) => setReady(cacheEnabled && value))
      .catch(() => setReady(false));
  }, [house, cacheEnabled, busy]);
  async function upload(item: { id: string; file: File }) {
    try {
      if (!navigator.onLine) throw new Error("Reconnect to upload photos");
      setBusy(true);
      const blob = await compressPhoto(item.file);
      const result = await api("/api/photos", {
        method: "POST",
        body: JSON.stringify({
          id: item.id,
          houseId: house.id,
          size: blob.size,
        }),
      });
      if (!result.ready) {
        const response = await fetch(result.url, {
          method: "PUT",
          headers: { "Content-Type": "image/jpeg" },
          body: blob,
        });
        if (!response.ok)
          throw new Error(
            "Upload failed. Check the connection and bucket CORS settings.",
          );
        await api(`/api/photos/${result.id}`, { method: "POST" });
      }
      setPending((list) => list.filter((p) => p.id !== item.id));
      await onChange();
    } catch (error) {
      setPending((list) =>
        list.map((p) =>
          p.id === item.id ? { ...p, error: errorText(error) } : p,
        ),
      );
      if (isUnauthorized(error)) await onError(error);
    } finally {
      setBusy(false);
    }
  }
  async function add(files: FileList | null) {
    if (!files) return;
    const list = [...files].map((file) => ({ id: crypto.randomUUID(), file }));
    setPending((previous) => [...previous, ...list]);
    for (const item of list) await upload(item);
  }
  async function setCover(photo: Photo) {
    try {
      setBusy(true);
      setPhotoError("");
      await api(`/api/houses/${house.id}`, {
        method: "PUT",
        body: JSON.stringify({
          version: house.version,
          data: { ...house.data, coverPhotoId: photo.id },
        }),
      });
      await onChange();
    } catch (error) {
      setPhotoError(errorText(error));
      await onError(error);
    } finally {
      setBusy(false);
    }
  }
  async function remove(photo: Photo) {
    if (!confirm("Remove this photo from the house?")) return;
    try {
      setBusy(true);
      setPhotoError("");
      await api(`/api/photos/${photo.id}`, { method: "DELETE" });
      await onChange();
    } catch (error) {
      setPhotoError(errorText(error));
      await onError(error);
    } finally {
      setBusy(false);
    }
  }
  const photoSection = (
    <section className="detail-section">
      <div className="section-heading">
        <div>
          <h2>Through our lens</h2>
          <p>
            {ready
              ? "Details and all photos saved offline"
              : cacheEnabled
                ? "Details saved when refreshed online; open photos to cache them"
                : "Phone cache cleared · refresh online to save a copy"}
          </p>
        </div>
        {photosOpen ? (
          <label
            className={`button ${!online || !editable || busy ? "disabled" : ""}`}
          >
            ＋ Choose photos
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={!online || !editable || busy}
              onChange={(e) => {
                void add(e.target.files);
                e.target.value = "";
              }}
              className="sr-only"
            />
          </label>
        ) : (
          <button
            disabled={!online || !editable || busy}
            onClick={() => setPhotosOpen(true)}
          >
            ＋ Add photos
          </button>
        )}
      </div>
      <div className="gallery">
        {house.photos.map((photo) => (
          <div key={photo.id} className="gallery-photo">
            <PhotoImage
              photo={photo}
              email={email}
              online={online}
              cacheEnabled={cacheEnabled}
              onError={onError}
              onCached={() => {
                onCachedRef.current();
                void readiness(house).then(setReady);
              }}
            />
            <button
              className="cover-toggle"
              disabled={!online || !editable || busy || primaryId === photo.id}
              onClick={() => void setCover(photo)}
            >
              {primaryId === photo.id
                ? "★ Primary photo"
                : "Set as primary photo"}
            </button>
            <button
              disabled={!online || !editable || busy}
              onClick={() => void remove(photo)}
              aria-label="Delete photo"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      {!house.photos.length && (
        <p className="muted">No photos yet. Add a few from your visit.</p>
      )}
      {pending.map((item) => (
        <div className="upload-row" key={item.id}>
          <PendingPhotoPreview file={item.file} />
          <span>
            {item.file.name}
            <small role="status">
              {item.error || "Compressing and uploading…"}
            </small>
          </span>
          <button
            disabled={!online || !editable || busy}
            onClick={() => void upload(item)}
          >
            Retry
          </button>
          <button
            disabled={busy}
            onClick={() => {
              void api(`/api/photos/${item.id}?pending=true`, {
                method: "DELETE",
              }).catch(() => {});
              setPending((list) => list.filter((p) => p.id !== item.id));
            }}
          >
            Remove
          </button>
        </div>
      ))}
    </section>
  );
  return (
    <>
      <VideoPreview link={house.data.youtubeLink} />
      <div className="detail-facts">
        <div>
          <small>ASKING PRICE</small>
          <strong>{money(house.data.price)}</strong>
        </div>
        <div>
          <small>OUR EXPECTED FINAL PRICE</small>
          <strong>{money(house.data.predictedPrice)}</strong>
          <p>Your manual estimate</p>
        </div>
        <div>
          <small>LAND AREA</small>
          <strong>
            {house.data.cents} <em>cents</em>
          </strong>
        </div>
        <div>
          <small>BEDROOMS / AGE</small>
          <strong>
            {house.data.bedrooms} <em>bed ·</em> {house.data.age} <em>years</em>
          </strong>
        </div>
      </div>
      {photosOpen ? (
        <dialog
          ref={photoDialog}
          className="editor photo-manager"
          aria-labelledby="photo-manager-title"
          onCancel={(event) => {
            event.preventDefault();
            closePhotos();
          }}
        >
          <div className="editor-header">
            <div>
              <p className="eyebrow">HOUSE PHOTOS</p>
              <h2 id="photo-manager-title">Add & manage photos</h2>
              <p>{label(house)} · Photos save as you add them.</p>
            </div>
            <button
              aria-label="Close photo manager"
              disabled={busy}
              onClick={closePhotos}
            >
              ×
            </button>
          </div>
          {photoError && (
            <p role="alert" className="notice">
              {photoError}
            </p>
          )}
          {photoSection}
          <div className="editor-footer">
            <button className="primary" disabled={busy} onClick={closePhotos}>
              Done with photos
            </button>
          </div>
        </dialog>
      ) : (
        photoSection
      )}
      <div className="detail-columns">
        <section className="detail-section">
          <h2>The property</h2>
          <dl>
            {[
              [
                "Built-up area",
                house.data.builtUp == null
                  ? "—"
                  : `${house.data.builtUp} sq ft`,
              ],
              ["Total bathrooms", house.data.bathrooms ?? "—"],
              ["Attached bathrooms", house.data.attachedBathrooms ?? "—"],
              ["Visited on", house.data.visitDate || "—"],
              ["Agent", house.agent?.name || "—"],
              ["Agent number", house.agent?.phone || "—"],
              ["Other contact", house.data.contact || "—"],
            ].map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="preserve">
            {house.data.description || "No description added."}
          </p>
        </section>
        <section className="detail-section">
          <h2>Location & visit notes</h2>
          <p className="preserve">
            {house.data.address || "No address added."}
          </p>
          {house.data.mapsLink && (
            <a
              className="map-link"
              href={house.data.mapsLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open house pin in Google Maps ↗
            </a>
          )}
          <h3>What we noticed</h3>
          <p className="preserve">{house.data.notes || "No notes yet."}</p>
        </section>
      </div>
      <p className="edit-meta">
        Last edited by {house.updatedBy} · {fmtDate(house.updatedAt)}
      </p>
    </>
  );
}
function HouseEditor({
  house,
  online,
  onClose,
  onSaved,
  onAuthError,
}: {
  house: House | null;
  online: boolean;
  onClose: () => void;
  onSaved: (house: House) => Promise<void>;
  onAuthError: (error: unknown) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  const data = house?.data || emptyHouse;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!navigator.onLine) {
      setError("Reconnect to save changes.");
      return;
    }
    const values = new FormData(event.currentTarget);
    const numeric = (key: string, required = false) =>
      values.get(key) === ""
        ? required
          ? undefined
          : null
        : Number(values.get(key));
    const next = { ...data } as Record<string, unknown>;
    for (const key of [
      "title",
      "description",
      "address",
      "contact",
      "notes",
      "mapsLink",
      "youtubeLink",
      "visitDate",
      "status",
    ])
      next[key] = values.get(key);
    next.agentId = values.get("agentId") || null;
    next.price =
      values.get("price") === ""
        ? undefined
        : lakhsToRupees(String(values.get("price")));
    next.predictedPrice =
      values.get("predictedPrice") === ""
        ? null
        : lakhsToRupees(String(values.get("predictedPrice")));
    for (const key of ["age", "cents", "bedrooms"])
      next[key] = numeric(key, true);
    for (const key of ["builtUp", "bathrooms", "attachedBathrooms"])
      next[key] = numeric(key);
    try {
      setBusy(true);
      const result = await api(
        house ? `/api/houses/${house.id}` : "/api/houses",
        {
          method: house ? "PUT" : "POST",
          body: JSON.stringify(
            house ? { version: house.version, data: next } : next,
          ),
        },
      );
      await onSaved(result);
    } catch (error) {
      setError(errorText(error));
      setConflict((error as { status?: number }).status === 409);
      if (isUnauthorized(error)) await onAuthError(error);
    } finally {
      setBusy(false);
    }
  }
  function close() {
    if (
      !busy &&
      !agentBusy &&
      (!form.current?.dataset.dirty || confirm("Discard your unsaved changes?"))
    )
      onClose();
  }
  const textFields: [keyof HouseInput, string][] = [
    ["title", "House name"],
    ["address", "Address / locality"],
    ["mapsLink", "Google Maps shared pin link"],
    ["youtubeLink", "YouTube video link"],
    ["contact", "Other contact details"],
  ];
  const numbers: [keyof HouseInput, string, boolean, string][] = [
    ["price", "Seller asking price (₹ lakh)", true, "any"],
    ["predictedPrice", "Expected final price (₹ lakh)", false, "any"],
    ["cents", "Land area (cents)", true, "0.01"],
    ["age", "Age in years · 0 = new", true, "1"],
    ["bedrooms", "Bedrooms", true, "1"],
    ["builtUp", "Built-up area (sq ft)", false, "0.01"],
    ["bathrooms", "Total bathrooms", false, "1"],
    ["attachedBathrooms", "Attached bathrooms", false, "1"],
  ];
  return (
    <dialog
      ref={dialog}
      className="editor"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-labelledby="editor-title"
    >
      <form
        ref={form}
        onSubmit={submit}
        onChange={() => {
          if (form.current) form.current.dataset.dirty = "true";
        }}
      >
        <div className="editor-header">
          <div>
            <p className="eyebrow">THE FAMILY NOTEBOOK</p>
            <h2 id="editor-title">
              {house ? "Edit this house" : "A new possibility."}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close editor"
            onClick={close}
            disabled={busy || agentBusy}
          >
            ×
          </button>
        </div>
        <p className="muted">
          Price, age, land area, and bedrooms are required. Everything else can
          wait.
        </p>
        <div className="form-grid">
          {textFields.map(([key, title]) => (
            <label key={key}>
              {title}
              <input
                name={key}
                type={
                  key === "mapsLink" || key === "youtubeLink" ? "url" : "text"
                }
                maxLength={key === "mapsLink" ? 2048 : 10000}
                defaultValue={String(data[key] || "")}
                placeholder={
                  key === "title" ? "e.g. The corner house in town" : "Optional"
                }
              />
            </label>
          ))}
          <AgentPicker
            initial={house?.agent}
            initialId={data.agentId}
            disabled={!online || busy}
            onBusyChange={setAgentBusy}
            onAuthError={onAuthError}
          />
          {numbers.map(([key, title, required, step]) => (
            <label key={key}>
              {title}
              {required && <span aria-hidden="true"> *</span>}
              <input
                name={key}
                type="number"
                required={required}
                step={step}
                min={
                  key === "price" ? "0.0000001" : key === "cents" ? "0.01" : "0"
                }
                defaultValue={
                  key === "price" || key === "predictedPrice"
                    ? house
                      ? rupeesToLakhs(data[key])
                      : ""
                    : house
                      ? String(data[key] ?? "")
                      : key === "age" || key === "bedrooms"
                        ? "0"
                        : ""
                }
              />
            </label>
          ))}
          <label>
            Visit date
            <input type="date" name="visitDate" defaultValue={data.visitDate} />
          </label>
          <label>
            Status
            <select name="status" defaultValue={data.status}>
              <option value="visited">Visited</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="rejected">Passed on</option>
            </select>
          </label>
          <label className="full-width">
            Description
            <textarea
              name="description"
              rows={3}
              maxLength={10000}
              defaultValue={data.description}
              placeholder="The house, its surroundings, what stood out…"
            />
          </label>
          <label className="full-width">
            Visit notes & other details
            <textarea
              name="notes"
              rows={4}
              maxLength={10000}
              defaultValue={data.notes}
              placeholder="Road access, water, parking, condition, documents, questions for the owner…"
            />
          </label>
        </div>
        {error && (
          <div className="notice" role="alert">
            {error}
            {conflict && (
              <button
                type="button"
                onClick={() => {
                  if (
                    confirm(
                      "Your form will close. Copy any notes you need before reloading.",
                    )
                  ) {
                    onClose();
                    window.location.reload();
                  }
                }}
              >
                Reload latest
              </button>
            )}
          </div>
        )}
        <div className="editor-footer">
          <button type="button" onClick={close} disabled={busy || agentBusy}>
            Cancel
          </button>
          <button
            className="primary"
            type="submit"
            disabled={busy || agentBusy || !online || conflict}
          >
            {busy ? "Saving…" : house ? "Save changes" : "Add house →"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function PendingPhotoPreview({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? (
    <img
      className="pending-photo"
      src={src}
      alt={`Pending upload: ${file.name}`}
    />
  ) : null;
}
