// The part's model with its comment thread. Loaded only when an RFQ page is opened.
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Group, Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { api, fetch_bytes, type Role } from "./api";
import { CommentActions } from "./CommentActions";
import { ErrorBoundary } from "./ErrorBoundary";
import { format_date, use_data, type Rfq } from "./rfq";
import { Scene, type Anchor, type Section } from "./Scene";

type Comment = Anchor & { _id: string; text: string; created_at: string; edited_at?: string; mine: boolean; author?: { name: string; role: Role } };

function count_triangles(model: Group) {
  let total = 0;
  model.traverse((object) => {
    const geometry = (object as Mesh).geometry;
    if (geometry) total += (geometry.index ?? geometry.attributes.position).count / 3;
  });
  return total;
}

export default function Model3D({ rfq, role }: { rfq: Rfq; role: Role }) {
  const [model, set_model] = useState<Group>();
  const [progress, set_progress] = useState(0);
  const [load_error, set_load_error] = useState("");
  const started = useRef(0);
  const [seconds, set_seconds] = useState<number>();
  const [fps, set_fps] = useState<number>();
  const [measure, set_measure] = useState(0);
  const [fit, set_fit] = useState(0);
  const [focus, set_focus] = useState(0);
  const [section, set_section] = useState<Section>({ axis: "off", keep: 50 });
  const [selected, set_selected] = useState<string>();
  const [draft, set_draft] = useState<Anchor>();
  const [text, set_text] = useState("");
  const [failed, set_failed] = useState("");
  // staff choose whose thread to read; a supplier only ever has their own
  const [company, set_company] = useState<string>();
  const thread = role === "supplier" ? undefined : (company ?? rfq.invitations?.[0]?.company_id);
  const has_thread = role === "supplier" || !!thread;

  const { data, error, reload } = use_data<Comment[]>(`/rfqs/${rfq._id}/comments${thread ? `?company_id=${thread}` : ""}`);
  const comments = has_thread ? (data ?? []) : [];
  const can_add = role !== "manager" && has_thread;

  useEffect(() => {
    const stop = new AbortController();
    started.current = performance.now();
    fetch_bytes(`/rfqs/${rfq._id}/model`, set_progress, stop.signal)
      .then((bytes) => new GLTFLoader().parseAsync(bytes, ""))
      .then((gltf) => !stop.signal.aborted && set_model(gltf.scene))
      .catch((e: Error) => !stop.signal.aborted && set_load_error(e.message));
    return () => stop.abort();
  }, [rfq._id]);

  // the same list of pins until a comment is actually added, so the view is not redrawn every refresh
  const ids = comments.map((c) => c._id + (c.edited_at ?? "")).join();
  const pins = useMemo(
    () => [
      ...comments.map((c, i) => ({
        id: c._id,
        label: String(i + 1),
        node_name: c.node_name,
        position: c.position,
        note: { text: c.text, by: `${c.author?.name} (${c.author?.role}), ${format_date(c.created_at)}${c.edited_at ? ", edited" : ""}`, mine: c.mine },
      })),
      ...(draft ? [{ id: "draft", label: "+", ...draft }] : []),
    ],
    [ids, draft],
  );

  // from the list, the camera turns to the pin; on the model, the comment just opens (or closes)
  const select = useCallback((id: string) => {
    set_selected(id);
    set_focus((n) => n + 1);
  }, []);
  const close = useCallback(() => set_selected(undefined), []);
  // a dot turns the model to its spot and opens the comment; a second click only closes it
  const toggle = useCallback((id: string) => (id === selected ? set_selected(undefined) : select(id)), [selected, select]);

  // the comment being rewritten, and its new wording
  const [editing, set_editing] = useState<{ id: string; text: string }>();
  // from the dot on the model: the list item opens for editing
  const edit = useCallback(
    (id: string) => set_editing({ id, text: data?.find((c) => c._id === id)?.text ?? "" }),
    [ids],
  );

  async function save() {
    set_failed("");
    try {
      await api(`/rfqs/${rfq._id}/comments/${editing!.id}`, { method: "PUT", body: { text: editing!.text } });
      set_editing(undefined);
      await reload();
    } catch (e) {
      set_failed((e as Error).message);
    }
  }

  const remove = useCallback(
    async (id: string) => {
      if (!window.confirm("Delete this comment? It disappears for everyone on this thread.")) return;
      set_failed("");
      try {
        await api(`/rfqs/${rfq._id}/comments/${id}`, { method: "DELETE" });
        set_selected(undefined);
        await reload();
      } catch (e) {
        set_failed((e as Error).message);
      }
    },
    [rfq._id, reload],
  );
  const pick = useCallback((anchor: Anchor) => {
    set_draft(anchor);
    set_selected("draft");
  }, []);
  const ready = useCallback(() => set_seconds((performance.now() - started.current) / 1000), []);
  const triangles = useMemo(() => model && count_triangles(model), [model]);

  async function add() {
    set_failed("");
    try {
      await api(`/rfqs/${rfq._id}/comments`, { method: "POST", body: { ...draft, text, company_id: thread } });
      set_draft(undefined);
      set_text("");
      set_selected(undefined);
      await reload();
    } catch (e) {
      set_failed((e as Error).message);
    }
  }

  return (
    <Card padding={5}>
      <VStack gap={3}>
        <Heading level={2}>3D model and comments</Heading>
        <div className="model">
          <VStack gap={2}>
            <div className="viewer">
              {model ? (
                <ErrorBoundary message="This computer cannot show 3D. Comments still work in the list.">
                  <Scene
                    model={model}
                    pins={pins}
                    selected={selected}
                    focus={focus}
                    fit={fit}
                    section={section}
                    measure={measure}
                    on_pick={can_add ? pick : undefined}
                    on_select={toggle}
                    on_close={close}
                    on_edit={edit}
                    on_delete={remove}
                    on_ready={ready}
                    on_fps={set_fps}
                  />
                </ErrorBoundary>
              ) : load_error ? (
                <Banner status="error" title={load_error} />
              ) : (
                <div className="viewer-loading">
                  <ProgressBar label={progress < 100 ? `Downloading the model: ${progress}%` : "Preparing the model…"} value={progress} max={100} />
                </div>
              )}
            </div>
            {model && (
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Button size="sm" label="Fit to view" onClick={() => set_fit((n) => n + 1)} />
                <label>
                  Section{" "}
                  <select value={section.axis} onChange={(e) => set_section({ ...section, axis: e.target.value as Section["axis"] })}>
                    <option value="off">Off</option>
                    <option value="x">Left to right</option>
                    <option value="y">Bottom to top</option>
                    <option value="z">Back to front</option>
                  </select>
                </label>
                {section.axis !== "off" && (
                  <input type="range" aria-label="Where to cut" min={0} max={100} value={section.keep} onChange={(e) => set_section({ ...section, keep: Number(e.target.value) })} />
                )}
                <Button size="sm" label="Measure frame rate" onClick={() => set_measure((n) => n + 1)} />
                <Text type="supporting" data-testid="model-stats">
                  {triangles?.toLocaleString("en-GB")} triangles{seconds !== undefined && ` · loaded in ${seconds.toFixed(1)} s`}
                  {fps !== undefined && ` · ${fps} frames a second`}
                </Text>
              </HStack>
            )}
          </VStack>

          <VStack gap={3}>
            {role !== "supplier" && (
              <label>
                Thread with{" "}
                <select
                  value={thread ?? ""}
                  onChange={(e) => {
                    set_company(e.target.value);
                    set_draft(undefined);
                    set_selected(undefined);
                  }}
                >
                  {rfq.invitations?.map((i) => (
                    <option key={i.company_id} value={i.company_id}>{i.name}</option>
                  ))}
                </select>
              </label>
            )}
            {(failed || error) && <Banner status="error" title={failed || error} />}
            {comments.length ? (
              <ol className="thread">
                {comments.map((c) => (
                  <li key={c._id}>
                    {editing?.id === c._id ? (
                      <form
                        className="new-comment"
                        onSubmit={(e) => {
                          e.preventDefault();
                          save();
                        }}
                      >
                        <textarea autoFocus required maxLength={2000} rows={3} aria-label="Edit comment" value={editing.text} onChange={(e) => set_editing({ id: c._id, text: e.target.value })} />
                        <HStack gap={2}>
                          <Button type="submit" size="sm" variant="primary" label="Save" isDisabled={!editing.text.trim()} />
                          <Button size="sm" label="Cancel" onClick={() => set_editing(undefined)} />
                        </HStack>
                      </form>
                    ) : (
                      <div className="comment">
                        <button className="comment-text" aria-pressed={c._id === selected} onClick={() => select(c._id)}>
                          <span>{c.text}</span>
                          <small>{c.author?.name} ({c.author?.role}), {format_date(c.created_at)}{c.edited_at && ", edited"}</small>
                        </button>
                        {c.mine && (
                          <CommentActions about={c.text} on_edit={() => set_editing({ id: c._id, text: c.text })} on_delete={() => remove(c._id)} />
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <Text color="secondary">No comments yet.</Text>
            )}
            {draft ? (
              <form
                className="new-comment"
                onSubmit={(e) => {
                  e.preventDefault();
                  add();
                }}
              >
                <textarea autoFocus required maxLength={2000} rows={3} aria-label="Comment" placeholder="What about this point?" value={text} onChange={(e) => set_text(e.target.value)} />
                <HStack gap={2}>
                  <Button type="submit" size="sm" variant="primary" label="Add comment" isDisabled={!text.trim()} />
                  <Button size="sm" label="Cancel" onClick={() => set_draft(undefined)} />
                </HStack>
              </form>
            ) : (
              can_add && <Text type="supporting">Click a point on the model to comment on it.</Text>
            )}
          </VStack>
        </div>
      </VStack>
    </Card>
  );
}
