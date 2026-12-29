import { Center } from "@astryxdesign/core/Center";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Boxes, LogOut } from "lucide-react";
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
    { href: "#/rfqs", label: user.role === "supplier" ? "My invitations" : "Requests for quotation", on: page !== "new" },
    ...(user.role === "buyer" ? [{ href: "#/rfqs/new", label: "New RFQ", on: page === "new" }] : []),
  ];

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/rfqs">
            <span className="brand-mark"><Boxes size={18} /></span>
            Supplier Portal
          </a>
          <nav aria-label="Main">
            {links.map((link) => (
              <a key={link.href} href={link.href} aria-current={link.on ? "page" : undefined}>
                {link.label}
              </a>
            ))}
          </nav>
          <span className="who">
            <strong>{user.name}</strong>
            <span>{user.role}</span>
          </span>
          <button
            className="sign-out"
            onClick={() => {
              sign_out();
              location.hash = "";
              set_user(null);
            }}
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </header>
      <main className="page">
        {page === "new" && user.role === "buyer" ? (
          <NewRfq />
        ) : page ? (
          <RfqPage key={page} id={page} role={user.role} />
        ) : (
          <RfqList role={user.role} />
        )}
      </main>
    </>
  );
}
