// Edit and delete, as icons. Plain elements with a CSS tooltip, so they also work
// inside the 3D view, which is outside the app's theme.
import { Pencil, Trash2 } from "lucide-react";

/** `about` names the comment for screen readers, when several are listed. */
export function CommentActions({ about, on_edit, on_delete }: { about?: string; on_edit: () => void; on_delete: () => void }) {
  const named = (verb: string) => (about ? `${verb} comment: ${about}` : verb);
  return (
    <span className="actions">
      <button className="icon-button" data-tip="Edit" aria-label={named("Edit")} onClick={on_edit}>
        <Pencil size={15} />
      </button>
      <button className="icon-button danger" data-tip="Delete" aria-label={named("Delete")} onClick={on_delete}>
        <Trash2 size={15} />
      </button>
    </span>
  );
}
