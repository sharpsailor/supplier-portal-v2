import { Center } from "@astryxdesign/core/Center";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ClipboardList, FilePlus2, LogOut, Menu } from "lucide-react";
import { useEffect, useState } from "react";
import { api, has_token, sign_out, type User } from "./api";
import { Login } from "./Login";
import { NewRfq } from "./NewRfq";
import { RfqList } from "./RfqList";
import { RfqPage } from "./RfqPage";

/** The address after # says which page is shown, so the back button works. */
function use_hash() {
  const [hash, set_hash] = useState(location.hash);
  useEffect(() => {
    // other # links are not pages
    const changed = () => (location.hash === "" || location.hash.startsWith("#/")) && set_hash(location.hash);
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  return hash;
}

export function App() {
  const [user, set_user] = useState<User | null>(null);
  const [loading, set_loading] = useState(has_token);
  const [, , page] = use_hash().split("/"); // #/rfqs/<page>
  // remembered, so the menu stays as it was left
  const [folded, set_folded] = useState(() => localStorage.getItem("menu_folded") === "true");

  useEffect(() => {
    if (!has_token()) return;
    api<User>("/me")
      .then(set_user)
      .catch(sign_out)
      .finally(() => set_loading(false));
  }, []);

  if (loading) return <Center minHeight="100dvh"><Spinner size="lg" /></Center>;
  if (!user) return <Login on_sign_in={set_user} />;

  // only pages that exist; more arrive with each step
  const links = [
    { href: "#/rfqs", label: user.role === "supplier" ? "My invitations" : "Requests for quotation", icon: ClipboardList, on: page !== "new" },
    ...(user.role === "buyer" ? [{ href: "#/rfqs/new", label: "New RFQ", icon: FilePlus2, on: page === "new" }] : []),
  ];

  function fold() {
    localStorage.setItem("menu_folded", String(!folded));
    set_folded(!folded);
  }

  return (
    <div className={folded ? "shell folded" : "shell"}>
      <aside className="side">
        <div className="side-user">
          <span className="avatar" aria-hidden="true">{user.name.slice(0, 2).toUpperCase()}</span>
          <span className="who">
            <strong>{user.name}</strong>
            <span>{user.role}</span>
          </span>
          <button className="fold" onClick={fold} aria-label={folded ? "Open the menu" : "Fold the menu"} aria-expanded={!folded}>
            <Menu size={18} />
          </button>
        </div>
        <nav aria-label="Main">
          <p className="side-title">Supplier Portal</p>
          {links.map(({ href, label, icon: Icon, on }) => (
            <a key={href} href={href} className="side-item" title={label} aria-current={on ? "page" : undefined}>
              <Icon size={20} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <button
          className="side-item sign-out"
          title="Sign out"
          onClick={() => {
            sign_out();
            location.hash = "";
            set_user(null);
          }}
        >
          <LogOut size={20} />
          <span>Sign out</span>
        </button>
      </aside>
      <main className="page">
        {page === "new" && user.role === "buyer" ? (
          <NewRfq />
        ) : page ? (
          <RfqPage key={page} id={page} role={user.role} />
        ) : (
          <RfqList role={user.role} />
        )}
      </main>
    </div>
  );
}
