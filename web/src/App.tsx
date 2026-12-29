import { AppShell } from "@astryxdesign/core/AppShell";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Heading } from "@astryxdesign/core/Heading";
import { List, ListItem } from "@astryxdesign/core/List";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { TopNav, TopNavHeading } from "@astryxdesign/core/TopNav";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useState } from "react";
import { api, has_token, sign_out, type Role, type User } from "./api";
import { Login } from "./Login";

// what each role will find here; the pages arrive one step at a time
const coming: Record<Role, string[]> = {
  buyer: ["RFQ list and new RFQ", "Quote comparison", "3D part viewer"],
  manager: ["Bid list approvals", "Supplier status", "Audit log", "Failed uploads"],
  supplier: ["My invitations", "Upload and quote", "3D part viewer"],
};

const badge = { buyer: "blue", manager: "purple", supplier: "teal" } as const;
const title = (role: Role) => role[0].toUpperCase() + role.slice(1);

export function App() {
  const [user, set_user] = useState<User | null>(null);
  const [loading, set_loading] = useState(has_token);

  useEffect(() => {
    if (!has_token()) return;
    api<User>("/me")
      .then(set_user)
      .catch(sign_out)
      .finally(() => set_loading(false));
  }, []);

  if (loading) return <Center minHeight="100dvh"><Spinner size="lg" /></Center>;
  if (!user) return <Login on_sign_in={set_user} />;

  return (
    <AppShell
      contentPadding={6}
      topNav={
        <TopNav
          heading={<TopNavHeading heading="Supplier Portal" headerEndContent={<Badge variant={badge[user.role]} label={title(user.role)} />} />}
          endContent={
            <>
              <Text>{user.name}</Text>
              <Button
                label="Sign out"
                variant="ghost"
                onClick={() => {
                  sign_out();
                  set_user(null);
                }}
              />
            </>
          }
        />
      }
    >
      <VStack gap={4} maxWidth={960}>
        <Heading level={1}>Welcome, {user.name}</Heading>
        <Card padding={4}>
          <List header={<Heading level={2}>Coming next</Heading>} hasDividers>
            {coming[user.role].map((item) => (
              <ListItem key={item} label={item} />
            ))}
          </List>
        </Card>
      </VStack>
    </AppShell>
  );
}
