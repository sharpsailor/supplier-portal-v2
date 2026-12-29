import { AppShell } from "@astryxdesign/core/AppShell";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { List, ListItem } from "@astryxdesign/core/List";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { ClipboardList, FilePlus2, House, LogOut } from "lucide-react";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useState } from "react";
import { api, has_token, sign_out, type Role, type User } from "./api";
import { Login } from "./Login";
import { NewRfq } from "./NewRfq";
import { RfqList } from "./RfqList";
import { RfqPage } from "./RfqPage";

// the supplier's pages arrive in a later step
const coming = ["My invitations", "Upload and quote", "3D part viewer"];

/** The address after # says which page is shown, so the back button works. */
function use_hash() {
  const [hash, set_hash] = useState(location.hash);
  useEffect(() => {
    // other # links, such as "Skip to content", are not pages
    const changed = () => (location.hash === "" || location.hash.startsWith("#/")) && set_hash(location.hash);
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  return hash;
}

const badge = { buyer: "blue", manager: "purple", supplier: "teal" } as const;
const title = (role: Role) => role[0].toUpperCase() + role.slice(1);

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

  const rfqs_open = user.role !== "supplier" && page !== "new";
  return (
    <AppShell
      contentPadding={6}
      height="fill"
      variant="wash"
      sideNav={
        <SideNav
          header={<SideNavHeading heading="Supplier Portal" subheading={`${title(user.role)} workspace`} />}
          footer={
            <VStack gap={2} padding={2}>
              <HStack gap={2} vAlign="center">
                <Badge variant={badge[user.role]} label={title(user.role)} />
                <Text weight="semibold">{user.name}</Text>
              </HStack>
              <Button
                label="Sign out"
                icon={<LogOut size={16} />}
                onClick={() => {
                  sign_out();
                  location.hash = "";
                  set_user(null);
                }}
              />
            </VStack>
          }
        >
          {/* only pages that exist; more arrive with each step */}
          <SideNavSection title="Menu" isHeaderHidden>
            {user.role === "supplier" ? (
              <SideNavItem label="Home" icon={House} href="#/" isSelected />
            ) : (
              <SideNavItem label="Requests for quotation" icon={ClipboardList} href="#/rfqs" isSelected={rfqs_open} />
            )}
            {user.role === "buyer" && <SideNavItem label="New RFQ" icon={FilePlus2} href="#/rfqs/new" isSelected={page === "new"} />}
          </SideNavSection>
        </SideNav>
      }
    >
      <VStack gap={5} maxWidth={1200}>
        {user.role === "supplier" ? (
          <>
            <Heading level={1}>Welcome, {user.name}</Heading>
            <Card padding={5}>
              <List header={<Heading level={2}>Coming next</Heading>} hasDividers>
                {coming.map((item) => (
                  <ListItem key={item} label={item} />
                ))}
              </List>
            </Card>
          </>
        ) : page === "new" && user.role === "buyer" ? (
          <NewRfq />
        ) : page ? (
          <RfqPage key={page} id={page} role={user.role} />
        ) : (
          <RfqList role={user.role} />
        )}
      </VStack>
    </AppShell>
  );
}
